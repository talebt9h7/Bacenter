import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, waContacts, waMessages } from '@/db/schema';
import { logOrderEvent } from '@/lib/order-history';
import { broadcast } from '@/lib/notify';
import { transitionOrder } from '@/lib/orders';
import { fetchMedia } from './client';
import type { WaConfig } from './config';
import { setMarketing } from './consent';
import { findOrCreateContact, touchContact } from './contacts';
import { announceStatus } from './events';
import { keepCopy } from './keep';
import { applyStatus, processQueue } from './queue';
import { ASK_ADS, errorKind, errorText, localPhone, optWord, previewOf, readAdsPayload, readPayload, toWaId, typeLabel, type Inbound, type WebhookEvents } from './rules';
import { applyTemplateUpdate, storeBase } from './templates';

type After = () => Promise<unknown>;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Stores one incoming message (once, however many times Meta repeats it) and returns what to do after answering Meta. */
async function receive(m: Inbound, config: WaConfig): Promise<After[]> {
  const jobs: After[] = [];
  const press = m.echo ? null : readPayload(m.payload), ads = m.echo ? null : readAdsPayload(m.payload);
  const result = await db.transaction(async tx => {
    const contact = await findOrCreateContact(tx, { phone: m.from, bsuid: m.bsuid, name: m.echo ? undefined : m.name, username: m.username });
    let orderId: number | null = null, action: string | null = null;
    if (press) {
      // The button names an order; it must be this person's order.
      const [order] = await tx.select({ id: orders.id, phone: orders.phone }).from(orders).where(eq(orders.id, press.orderId));
      const [asked] = await tx.select({ id: waMessages.id }).from(waMessages).where(and(eq(waMessages.contactId, contact.id), eq(waMessages.orderId, press.orderId), eq(waMessages.direction, 'out'))).limit(1);
      if (order && (asked || (contact.phone && toWaId(order.phone) === contact.phone))) { orderId = order.id; action = press.action; }
    }
    const [row] = await tx.insert(waMessages).values({ contactId: contact.id, direction: m.echo ? 'out' : 'in', kind: m.echo ? 'phone' : 'customer', orderId, action, type: m.type, body: m.body, media: m.media, wamid: m.wamid, replyTo: m.replyTo || null, status: m.echo ? 'sent' : 'received', sentAt: m.echo ? m.at : null, createdAt: m.at }).onConflictDoNothing().returning({ id: waMessages.id });
    if (!row) return null; // already stored
    const word = !m.echo && m.type === 'text' && !m.payload ? optWord(m.body) : null;
    if (m.type !== 'reaction' || m.body) await touchContact(tx, contact.id, { at: m.at, opens: m.type !== 'reaction', preview: previewOf(m.type, m.body), direction: m.echo ? 'out' : 'in', unread: !m.echo && action !== 'confirm' && m.type !== 'reaction' && !ads && !word });
    if (word === 'out' || word === 'in') await tx.update(waContacts).set({ optedOut: word === 'out' }).where(eq(waContacts.id, contact.id));
    if (word === 'out') await setMarketing(tx, contact, false, 'keyword');
    const offers = ads ? ads.yes : word === 'ads-in' ? true : word === 'ads-out' ? false : null;
    if (offers !== null) { await setMarketing(tx, contact, offers, ads ? 'button' : 'keyword'); if (offers) await tx.update(waContacts).set({ optedOut: false }).where(eq(waContacts.id, contact.id)); }
    let firstPress = false, ask = false;
    if (orderId && action) {
      const [before] = await tx.select({ n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.orderId, orderId), eq(waMessages.action, action), eq(waMessages.direction, 'in')));
      firstPress = before.n === 1;
      if (firstPress) await logOrderEvent(tx, { orderId, type: 'note', message: action === 'confirm' ? 'الزبون أكد الطلب من واتساب' : 'الزبون طلب تعديل على الطلب من واتساب' }, { by: 'customer' });
    }
    // Permission for offers is asked for once per person, right after they confirm an order.
    if (firstPress && action === 'confirm' && config.askMarketing && contact.marketing === '' && !contact.adsAskedAt) { ask = true; await tx.update(waContacts).set({ adsAskedAt: new Date() }).where(eq(waContacts.id, contact.id)); }
    return { id: row.id, contact, orderId, action, word, firstPress, offers, ask };
  });
  if (!result) return jobs;
  const file = m.media;
  if (file && m.type !== 'video') jobs.push(async () => { const got = await fetchMedia(config, file.id); if (got) await keepCopy(result.id, m.type, got.mime || file.mime, Buffer.from(await new Response(got.body).arrayBuffer())); });
  if (m.echo) return jobs;
  const { contact, orderId, action, word, firstPress, offers, ask } = result;
  const say = async (body: string, data: Record<string, string> = {}) => {
    const [row] = await db.insert(waMessages).values({ contactId: contact.id, direction: 'out', kind: 'auto', orderId, body, data, status: 'queued', category: 'service' }).returning({ id: waMessages.id });
    await processQueue({ ids: [row.id] });
  };
  if (offers !== null) jobs.push(() => say(offers ? 'تمام، نبلغك هنا بالجديد والعروض. لإيقافها بأي وقت اكتب: ايقاف العروض' : 'تمام، ما راح توصلك عروض. رسائل طلباتك تبقى توصلك عادي.'));
  else if (word) jobs.push(() => say(word === 'out' ? 'تم، ما راح توصلك رسائل تلقائية من أور للجلود. إذا غيرت رأيك اكتب: تفعيل' : 'تم تفعيل رسائل أور للجلود.'));
  else if (firstPress && config.ackButtons) jobs.push(() => say(action === 'confirm' ? 'وصل تأكيدك، شكراً. نجهز طلبك ونبلغك هنا أول ما ينشحن.' : 'تمام، اكتبلنا شنو تريد تعدل على الطلب وفريقنا يرد عليك هنا.'));
  if (ask) jobs.push(() => say(ASK_ADS, { ask: 'ads' }));
  if (firstPress && action === 'confirm' && config.autoConfirm && orderId) jobs.push(async () => {
    const [order] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId));
    if (order?.status !== 'pending') return;
    try { await transitionOrder(orderId, 'confirmed', { by: 'customer' }); await announceStatus(orderId, 'confirmed'); }
    catch (error) { await logOrderEvent(db, { orderId, type: 'note', message: `ما تأكد الطلب تلقائياً: ${error instanceof Error && error.message === 'INSUFFICIENT_STOCK' ? 'المخزون ما يكفي' : 'خطأ'}` }, { by: 'system' }); }
  });
  // The first message since staff last read this chat rings on Telegram; the ones after it do not.
  if (config.notifyInbound && contact.unread === 0 && action !== 'confirm' && m.type !== 'reaction' && !word && !ads) jobs.push(async () => broadcast(`💬 <b>رسالة واتساب من ${esc(contact.name || m.name || localPhone(contact.phone ?? '') || 'زبون')}</b>\n${esc((m.body || typeLabel(m.type)).slice(0, 300))}\n🔗 ${await storeBase()}/admin/whatsapp?chat=${contact.id}`));
  return jobs;
}

/** Applies a verified webhook. Anything that throws makes the route answer 500, and Meta sends it again. */
export async function applyWebhook(events: WebhookEvents, config: WaConfig): Promise<After[]> {
  const jobs: After[] = [];
  for (const m of events.messages) jobs.push(...await receive(m, config));
  for (const s of events.statuses) await applyStatus(s, errorText, code => errorKind(code));
  for (const t of events.templates) await applyTemplateUpdate(t);
  for (const p of events.preferences) await db.transaction(async tx => setMarketing(tx, await findOrCreateContact(tx, { phone: p.from, bsuid: p.bsuid }), !p.stop, 'whatsapp'));
  // A BSUID arrives with the delivery update too: remember it, so the customer is recognised later without a number.
  const ids = events.statuses.filter(s => s.bsuid && s.ours).map(s => s.ours!);
  if (ids.length) {
    const rows = await db.select({ id: waMessages.id, contactId: waMessages.contactId, phone: waContacts.phone, bsuid: waContacts.bsuid }).from(waMessages).innerJoin(waContacts, eq(waContacts.id, waMessages.contactId)).where(inArray(waMessages.id, ids));
    for (const row of rows) { const bsuid = events.statuses.find(s => s.ours === row.id)?.bsuid; if (bsuid && row.phone && !row.bsuid) await db.transaction(tx => findOrCreateContact(tx, { phone: row.phone!, bsuid })); }
  }
  return jobs;
}
