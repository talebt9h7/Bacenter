import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { waContacts, waMessages } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { getProductById } from '@/lib/products';
import { markRead, uploadImage, uploadMedia } from '@/lib/whatsapp/client';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';
import { thread } from '@/lib/whatsapp/data';
import { queueOrderEvent } from '@/lib/whatsapp/events';
import { prepareFile, type Prepared } from '@/lib/whatsapp/files';
import { keepCopy, libraryPhoto, PARTS, takeParts, toJpeg } from '@/lib/whatsapp/keep';
import { productCard } from '@/lib/whatsapp/product-card';
import { processQueue } from '@/lib/whatsapp/queue';
import { isEmoji } from '@/lib/whatsapp/reply-text';
import { windowOpen } from '@/lib/whatsapp/rules';
import { storeBase } from '@/lib/whatsapp/templates';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const UPLOAD = /^[0-9a-f-]{36}$/;
type Ctx = { params: Promise<{ id: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(_: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'view'))) return bad('Forbidden', 403);
  const id = Number((await params).id), data = Number.isInteger(id) ? await thread(id) : null;
  return data ? NextResponse.json(data, { headers: { 'Cache-Control': 'no-store' } }) : bad('المحادثة غير موجودة.', 404);
}
/** { read: true } when staff opens the chat; { optedOut } to stop or restart automatic messages. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'manage'))) return bad('Forbidden', 403);
  const id = Number((await params).id), body = await request.json().catch(() => ({}));
  if (!Number.isInteger(id)) return bad('Invalid request');
  if (typeof body.optedOut === 'boolean') await db.update(waContacts).set({ optedOut: body.optedOut }).where(eq(waContacts.id, id));
  if (body.read) {
    await db.update(waContacts).set({ unread: 0 }).where(eq(waContacts.id, id));
    const [last] = await db.select({ wamid: waMessages.wamid }).from(waMessages).where(and(eq(waMessages.contactId, id), eq(waMessages.direction, 'in'))).orderBy(desc(waMessages.id)).limit(1);
    const config = await loadConfig();
    if (last?.wamid && isConnected(config) && config.mode !== 'off') await markRead(config, last.wamid);
  }
  return NextResponse.json({ ok: true });
}
type Body = { text?: unknown; followUp?: unknown; replyTo?: unknown; react?: { messageId?: unknown; emoji?: unknown }; product?: { productId?: unknown; variantId?: unknown }; upload?: { id?: unknown; parts?: unknown; name?: unknown }; caption?: unknown; voice?: unknown };
/** A message in this chat that WhatsApp knows, for quoting it or reacting to it. */
async function target(contactId: number, value: unknown) {
  const id = Number(value);
  const [row] = Number.isInteger(id) && id > 0 ? await db.select({ wamid: waMessages.wamid, direction: waMessages.direction }).from(waMessages).where(and(eq(waMessages.id, id), eq(waMessages.contactId, contactId))) : [];
  return row?.wamid ? { wamid: row.wamid, direction: row.direction } : null;
}
/**
 * What staff send: JSON { text } | { followUp: orderId } | { react: { messageId, emoji } } | { product } | { upload } (a big file sent
 * in parts before), or a form with a file. `replyTo` quotes a message of the same chat.
 */
export async function POST(request: NextRequest, { params }: Ctx) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return bad('Forbidden', 403);
  const id = Number((await params).id);
  const [contact] = Number.isInteger(id) ? await db.select().from(waContacts).where(eq(waContacts.id, id)) : [];
  if (!contact) return bad('المحادثة غير موجودة.', 404);
  const config = await loadConfig();
  if (!isConnected(config) || config.mode === 'off') return bad('إرسال واتساب متوقف. شغّله من الإعدادات.', 409);
  const form = request.headers.get('content-type')?.startsWith('multipart/') ? await request.formData().catch(() => null) : null;
  const body: Body = form ? { caption: form.get('caption'), replyTo: form.get('replyTo'), voice: form.get('voice') === '1' } : await request.json().catch(() => ({}));
  let messageId: number | null = null, sentFile: Prepared | null = null;
  if (body.followUp) {
    messageId = await queueOrderEvent(Number(body.followUp), 'follow_up', { force: true, sentBy: actor.name });
    if (!messageId) return bad('ما كدرنا نجهز رسالة المتابعة لهذا الطلب.');
  } else {
    if (!windowOpen(contact.lastInboundAt)) return bad('مرت 24 ساعة على آخر رسالة من الزبون. ابعث رسالة متابعة، ومن يرد تكدر تكتبله.', 409);
    const clean = (v: unknown, max: number) => String(v ?? '').replace(/\r/g, '').trim().slice(0, max);
    const row: typeof waMessages.$inferInsert = { contactId: id, direction: 'out', kind: 'staff', status: 'queued', category: 'service', sentBy: actor.name, type: 'text', body: '' };
    if (body.replyTo) { const t = await target(id, body.replyTo); if (!t) return bad('الرسالة اللي ترد عليها ما موجودة.'); row.replyTo = t.wamid; }
    if (body.react) {
      const t = await target(id, body.react.messageId), emoji = String(body.react.emoji ?? '');
      if (!t || t.direction !== 'in' || !isEmoji(emoji)) return bad('التفاعل يصير على رسائل الزبون بس.');
      Object.assign(row, { type: 'reaction', body: emoji, replyTo: t.wamid });
    } else if (body.product) {
      const product = await getProductById(String(body.product.productId ?? '')), color = product?.colors.find(c => c.id === Number(body.product!.variantId)) ?? product?.colors.find(c => c.stock > 0) ?? product?.colors[0];
      if (!product || !color) return bad('القطعة ما موجودة بالمتجر أو مخفية.');
      const card = productCard(product, color, await storeBase()), photo = await libraryPhoto(card.image).catch(() => null);
      let imageId = '';
      if (photo) { const up = await uploadImage(config, photo); if (!up.ok) return bad(up.error, 502); imageId = up.data.id; }
      Object.assign(row, { type: 'product', body: card.text, data: { url: card.url, image: card.image, product: product.id, ...(imageId ? { imageId } : {}) } });
    } else if (form || body.upload) {
      let data: Buffer | null = null, name = '';
      if (form) { const file = form.get('file'); if (file instanceof File) { data = Buffer.from(await file.arrayBuffer()); name = file.name; } }
      else { const u = body.upload!, parts = Number(u.parts); if (UPLOAD.test(String(u.id)) && parts >= 1 && parts <= PARTS) data = await takeParts(String(u.id), parts); name = String(u.name ?? ''); }
      if (!data) return bad('الملف ما وصل كامل. ابعثه مرة ثانية.');
      const file = prepareFile(data, name, body.voice === true);
      if ('error' in file) return bad(file.error);
      if (file.type === 'image') { try { file.data = await toJpeg(file.data); } catch { return bad('الصورة ما تنقرا. جرب صورة ثانية.'); } }
      const up = await uploadMedia(config, file);
      if (!up.ok) return bad(up.error, 502);
      sentFile = file;
      Object.assign(row, { type: file.type, body: file.type === 'audio' ? '' : clean(body.caption, 1000), media: { id: up.data.id, mime: file.mime, ...(file.type === 'document' ? { name: file.name } : {}), ...(file.voice ? { voice: true } : {}), ...(file.seconds ? { seconds: file.seconds } : {}) } });
    } else {
      row.body = clean(body.text, 4000);
      if (!row.body) return bad('اكتب الرسالة.');
    }
    [{ id: messageId }] = await db.insert(waMessages).values(row).returning({ id: waMessages.id });
    if (sentFile) await keepCopy(messageId, sentFile.type, sentFile.mime, sentFile.data);
  }
  await processQueue({ ids: [messageId!] });
  const [row] = await db.select({ status: waMessages.status, error: waMessages.error }).from(waMessages).where(eq(waMessages.id, messageId!));
  const data = await thread(id);
  return NextResponse.json({ ...data, ...(row.status === 'failed' || row.status === 'skipped' ? { error: row.error } : {}) }, { status: row.status === 'failed' || row.status === 'skipped' ? 502 : 201 });
}
