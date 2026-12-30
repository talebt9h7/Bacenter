import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '@/db';
import { waContacts, waMessages } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { markRead, uploadImage } from '@/lib/whatsapp/client';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';
import { thread } from '@/lib/whatsapp/data';
import { queueOrderEvent } from '@/lib/whatsapp/events';
import { processQueue } from '@/lib/whatsapp/queue';
import { windowOpen } from '@/lib/whatsapp/rules';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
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
/** A staff reply: JSON { text } or { followUp: orderId }, or a form with an image and an optional caption. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return bad('Forbidden', 403);
  const id = Number((await params).id);
  const [contact] = Number.isInteger(id) ? await db.select().from(waContacts).where(eq(waContacts.id, id)) : [];
  if (!contact) return bad('المحادثة غير موجودة.', 404);
  const config = await loadConfig();
  if (!isConnected(config) || config.mode === 'off') return bad('إرسال واتساب متوقف. شغّله من الإعدادات.', 409);
  const form = request.headers.get('content-type')?.startsWith('multipart/') ? await request.formData() : null;
  const body = form ? {} as { text?: unknown; followUp?: unknown } : await request.json().catch(() => ({})) as { text?: unknown; followUp?: unknown };
  let messageId: number | null = null;
  if (body.followUp) {
    messageId = await queueOrderEvent(Number(body.followUp), 'follow_up', { force: true, sentBy: actor.name });
    if (!messageId) return bad('ما كدرنا نجهز رسالة المتابعة لهذا الطلب.');
  } else {
    if (!windowOpen(contact.lastInboundAt)) return bad('مرت 24 ساعة على آخر رسالة من الزبون. ابعث رسالة متابعة، ومن يرد تكدر تكتبله.', 409);
    const text = String(form ? form.get('caption') ?? '' : body.text ?? '').replace(/\r/g, '').trim().slice(0, form ? 1000 : 4000);
    const base = { contactId: id, direction: 'out', kind: 'staff', status: 'queued', category: 'service', sentBy: actor.name, body: text };
    if (form) {
      const file = form.get('image');
      if (!(file instanceof File) || !file.type.startsWith('image/') || file.size > 12 * 1024 * 1024) return bad('اختار صورة أصغر من 12 ميغا.');
      let jpeg: Buffer;
      try { jpeg = await sharp(Buffer.from(await file.arrayBuffer())).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 84 }).toBuffer(); }
      catch { return bad('الصورة ما تنقرا. جرب صورة ثانية.'); }
      const up = await uploadImage(config, jpeg);
      if (!up.ok) return bad(up.error, 502);
      [{ id: messageId }] = await db.insert(waMessages).values({ ...base, type: 'image', media: { id: up.data.id, mime: 'image/jpeg' } }).returning({ id: waMessages.id });
    } else {
      if (!text) return bad('اكتب الرسالة.');
      [{ id: messageId }] = await db.insert(waMessages).values(base).returning({ id: waMessages.id });
    }
  }
  await processQueue({ ids: [messageId!] });
  const [row] = await db.select({ status: waMessages.status, error: waMessages.error }).from(waMessages).where(eq(waMessages.id, messageId!));
  const data = await thread(id);
  return NextResponse.json({ ...data, ...(row.status === 'failed' || row.status === 'skipped' ? { error: row.error } : {}) }, { status: row.status === 'failed' || row.status === 'skipped' ? 502 : 201 });
}
