import { and, asc, eq, gte, inArray, lt, lte, ne, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, shippingZones, waCampaigns, waContacts, waMessages } from '@/db/schema';
import { numberFormat } from '@/lib/number-format';
import { startOfBaghdadToday } from '@/lib/report-period';
import { clickCode, trackToken } from '@/lib/order-track';
import { stillAgrees } from './audience';
import { sendMessage } from './client';
import { getHealth, loadConfig, setHealth, type WaConfig } from './config';
import { touchContact, type Contact } from './contacts';
import { askAdsMessage, campaignMessage, daysText, EVENT_DEFS, EVENT_STATUSES, isEvent, localPhone, MAX_ATTEMPTS, movesForward, planSends, renderBody, retryDelay, sessionMessage, templateMessage, windowOpen, type Outgoing, type WaEvent } from './rules';
import { approvedTemplate, storeBase } from './templates';

export type Message = typeof waMessages.$inferSelect;
type Order = typeof orders.$inferSelect;
/** A message whose sending was cut off is only tried again after Meta had time to report on it. */
const STUCK_MS = 10 * 60e3;
/** An order update nobody could send for a day is old news. */
const EXPIRE_MS = 24 * 3600e3;
const HOLD_MS = 15 * 60e3;

const iqd = (n: number) => `${numberFormat('en-US').format(Math.round(n))} د.ع`;
const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'زبوننا';
export function orderValues(order: Order, zone?: { nameAr: string; minDays: number; maxDays: number } | null): Record<string, string> {
  const items = (Array.isArray(order.items) ? order.items : []) as { name: string; color?: string; quantity: number }[];
  const due = Math.max(0, order.totalCents - (order.paidCents ?? 0));
  const paid = order.paymentStatus === 'paid';
  const amount = paid ? `${iqd(order.totalCents)} مدفوع` : order.fulfillment === 'pickup' ? iqd(due) : order.paymentMethod === 'cod' ? `${iqd(due)} عند الاستلام` : iqd(due);
  const list = items.map(i => `${i.name}${i.color ? ` (${i.color})` : ''} ×${i.quantity}`);
  return {
    الاسم: firstName(order.name), رقم_الطلب: order.reference, القطع: list.slice(0, 4).join('، ') + (list.length > 4 ? ` و${list.length - 4} غيرها` : ''), المبلغ: amount,
    المحافظة: zone?.nameAr || order.governorate, مدة_التوصيل: zone ? daysText(zone.minDays, zone.maxDays) : 'أيام قليلة',
  };
}
type Built = { skip: string } | { later: Date } | { payload: Record<string, unknown>; body: string; template: string | null; category: string; type: string };
/** Turns a queued row into what is really sent, using the order as it is now. */
async function build(row: Message, contact: Contact, config: WaConfig): Promise<Built> {
  if (row.kind === 'campaign') {
    const [c] = row.campaignId ? await db.select().from(waCampaigns).where(eq(waCampaigns.id, row.campaignId)) : [];
    if (!c?.template) return { skip: 'الحملة انحذفت' };
    if (row.data.test) { if (!contact.phone || !config.testPhones.includes(contact.phone)) return { skip: 'الرقم مو من أرقام التجربة' }; }
    else {
      if (contact.optedOut || !(await stillAgrees(contact.id))) return { skip: 'الزبون أوقف العروض قبل الإرسال' };
      const [slot] = planSends({ sendAt: new Date(), count: 1, perDay: 1 });
      if (slot.getTime() > Date.now() + 60e3) return { later: slot }; // night fell before its turn
      // Also holds after a pause or an outage, when several days' messages are due together.
      const today = startOfBaghdadToday(), [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.campaignId, c.id), gte(waMessages.sentAt, today), sql`${waMessages.data}->>'test' is null`));
      if (n >= c.dailyLimit) return { later: planSends({ sendAt: new Date(today.getTime() + 24 * 3600e3), count: 1, perDay: 1 })[0] };
    }
    return { payload: campaignMessage(c.template, { body: c.body, values: row.data, link: clickCode(row.id), campaignId: c.id, imageId: row.data.imageId }), body: renderBody(c.body, row.data), template: c.template, category: 'marketing', type: 'template' };
  }
  if (row.kind !== 'event') {
    if (!windowOpen(contact.lastInboundAt)) return { skip: 'مرت 24 ساعة على آخر رسالة من الزبون' };
    if (row.data.ask === 'ads') return { payload: askAdsMessage(), body: row.body, template: null, category: 'service', type: 'text' };
    if (row.type === 'image' && row.media) return { payload: { type: 'image', image: { id: row.media.id, ...(row.body ? { caption: row.body } : {}) } }, body: row.body, template: null, category: 'service', type: 'image' };
    return { payload: { type: 'text', text: { body: row.body, preview_url: true } }, body: row.body, template: null, category: 'service', type: 'text' };
  }
  if (!isEvent(row.event)) return { skip: 'نوع رسالة غير معروف' };
  const event: WaEvent = row.event, def = EVENT_DEFS[event];
  if (contact.optedOut) return { skip: 'الزبون أوقف الرسائل' };
  let values: Record<string, string> = { ...row.data }, link = row.data.link || undefined;
  if (row.orderId) {
    const [order] = await db.select().from(orders).where(eq(orders.id, row.orderId));
    if (!order) return { skip: 'الطلب انحذف' };
    const allowed = EVENT_STATUSES[event];
    if (allowed && !allowed.includes(order.status)) return { skip: 'حالة الطلب تغيرت قبل الإرسال' };
    if (event === 'order_paid' && order.paymentStatus !== 'paid') return { skip: 'الدفع تغير قبل الإرسال' };
    const [zone] = await db.select().from(shippingZones).where(eq(shippingZones.code, order.governorate));
    values = { ...orderValues(order, zone), ...row.data };
    link = `${order.reference}.${trackToken(order.reference)}`;
  } else if (def.vars.includes('رقم_الطلب') && !row.data['رقم_الطلب']) return { skip: 'الطلب انحذف' };
  const approved = await approvedTemplate(event);
  const out: Outgoing = { event, body: approved?.body ?? def.body, values, link, orderId: row.orderId };
  const body = renderBody(out.body, values);
  // Marketing always goes as an approved text. Order updates use the open window when there is one: the first 1,000 a month are free.
  if (def.category === 'UTILITY' && windowOpen(contact.lastInboundAt)) return { payload: sessionMessage(out, await storeBase()), body, template: null, category: 'service', type: 'text' };
  if (!approved) return { skip: 'نص هذه الرسالة بعده ما موافق عليه من Meta' };
  return { payload: templateMessage(approved.name, out), body, template: approved.name, category: approved.category.toLowerCase(), type: 'template' };
}
const settle = (id: number, set: Partial<Message>) => db.update(waMessages).set(set).where(and(eq(waMessages.id, id), eq(waMessages.status, 'sending')));

async function deliver(row: Message, config: WaConfig): Promise<'ok' | 'hold'> {
  const [contact] = await db.select().from(waContacts).where(eq(waContacts.id, row.contactId));
  if (!contact) return 'ok';
  if (config.mode === 'test' && !row.data.test && !(contact.phone && config.testPhones.includes(contact.phone))) { await settle(row.id, { status: 'skipped', error: 'وضع التجربة: الرقم مو من أرقام التجربة' }); return 'ok'; }
  const built = await build(row, contact, config);
  if ('later' in built) { await settle(row.id, { status: 'queued', attempts: Math.max(0, row.attempts - 1), sendAfter: built.later }); return 'ok'; }
  if ('skip' in built) { await settle(row.id, { status: row.kind === 'event' || row.kind === 'campaign' ? 'skipped' : 'failed', error: built.skip }); return 'ok'; }
  await db.update(waMessages).set({ body: built.body, template: built.template, category: built.category, type: built.type }).where(eq(waMessages.id, row.id));
  const r = await sendMessage(config, contact, row.id, built.payload, row.replyTo);
  if (r.ok) {
    const now = new Date();
    // Meta's "delivered" can arrive before this line runs; it is never pulled back.
    await db.update(waMessages).set({ wamid: r.wamid, sentAt: sql`coalesce(${waMessages.sentAt}, ${now.toISOString()}::timestamp)`, errorCode: null, error: null, status: sql`case when ${waMessages.status} = 'sending' then 'accepted' else ${waMessages.status} end` }).where(eq(waMessages.id, row.id));
    await touchContact(db, contact.id, { at: now, preview: built.body || 'صورة', direction: 'out' });
    return 'ok';
  }
  if (r.kind === 'unknown') { await db.update(waMessages).set({ error: r.error }).where(eq(waMessages.id, row.id)); return 'ok'; } // stays "sending"; see STUCK_MS
  if (r.kind === 'account') {
    const now = Date.now();
    await setHealth({ code: r.code ?? 0, message: r.error, at: new Date(now).toISOString(), until: new Date(now + HOLD_MS).toISOString() });
    // Order updates wait for the fix; a staff reply fails now, so the person writing sees it.
    await settle(row.id, row.kind === 'event' || (row.kind === 'campaign' && !row.data.test) ? { status: 'queued', attempts: Math.max(0, row.attempts - 1), sendAfter: new Date(now + HOLD_MS), errorCode: r.code, error: r.error } : { status: 'failed', errorCode: r.code, error: r.error });
    return 'hold';
  }
  if (r.code === 131050) await db.update(waContacts).set({ marketing: 'no', marketingAt: new Date(), marketingSource: 'whatsapp' }).where(eq(waContacts.id, contact.id));
  if (r.kind === 'retry' && row.attempts < MAX_ATTEMPTS) await settle(row.id, { status: 'queued', sendAfter: new Date(Date.now() + retryDelay(row.attempts)), errorCode: r.code, error: r.error });
  else await settle(row.id, { status: 'failed', errorCode: r.code, error: r.code === 100 && r.detail ? `${r.error}: ${r.detail}` : r.error });
  return 'ok';
}

/** Messages of a paused campaign wait; order updates always go before offers. */
const running = sql`(${waMessages.campaignId} is null or exists (select 1 from ${waCampaigns} where ${waCampaigns.id} = ${waMessages.campaignId} and ${waCampaigns.status} = 'sending'))`;
/** Sends what is due. Several calls at once are safe: each row is taken by one of them only. */
export async function processQueue({ ids, limit = 25, budgetMs = 45_000 }: { ids?: number[]; limit?: number; budgetMs?: number } = {}) {
  const started = Date.now(), done = { sent: 0, held: false };
  const config = await loadConfig();
  if (config.mode === 'off' || !config.connectedAt) return done;
  const now = new Date();
  if (!ids) {
    const health = await getHealth();
    if (health && new Date(health.until) > now) return { ...done, held: true };
    await db.update(waMessages).set({ status: 'queued', claimedAt: null }).where(and(eq(waMessages.status, 'sending'), lt(waMessages.claimedAt, new Date(now.getTime() - STUCK_MS)), lt(waMessages.attempts, MAX_ATTEMPTS)));
    await db.update(waMessages).set({ status: 'failed', error: 'ما وصل رد من Meta بعد عدة محاولات' }).where(and(eq(waMessages.status, 'sending'), lt(waMessages.claimedAt, new Date(now.getTime() - STUCK_MS))));
    await db.update(waMessages).set({ status: 'skipped', error: 'فات وقتها: مر يوم وما انرسلت' }).where(and(eq(waMessages.status, 'queued'), eq(waMessages.kind, 'event'), lt(waMessages.createdAt, new Date(now.getTime() - EXPIRE_MS))));
    // Safety stop: far more automatic messages in one day than the shop ever needs means something is wrong.
    const [{ today }] = await db.select({ today: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.kind, 'event'), gte(waMessages.sentAt, startOfBaghdadToday())));
    if (today >= config.dailyCap) { if (!health || health.code !== -1 || new Date(health.until) <= now) await setHealth({ code: -1, message: `وصل الإرسال التلقائي الحد اليومي (${config.dailyCap} رسالة)، ويكمل باچر`, at: now.toISOString(), until: new Date(startOfBaghdadToday().getTime() + 24 * 3600e3).toISOString() }); return { ...done, held: true }; }
    limit = Math.min(limit, config.dailyCap - today);
  }
  while (Date.now() - started < budgetMs) {
    const due = db.select({ id: waMessages.id }).from(waMessages).where(and(eq(waMessages.status, 'queued'), ids ? inArray(waMessages.id, ids) : and(lte(waMessages.sendAfter, new Date()), running))).orderBy(sql`(${waMessages.kind} = 'campaign')`, asc(waMessages.sendAfter), asc(waMessages.id)).limit(Math.min(5, limit - done.sent)).for('update', { skipLocked: true });
    const rows = await db.update(waMessages).set({ status: 'sending', claimedAt: new Date(), attempts: sql`${waMessages.attempts} + 1` }).where(inArray(waMessages.id, due)).returning();
    if (!rows.length) break;
    // One customer's messages keep their order; different customers go in parallel.
    const byContact = new Map<number, Message[]>();
    for (const row of rows.sort((a, b) => a.id - b.id)) byContact.set(row.contactId, [...(byContact.get(row.contactId) ?? []), row]);
    const results = await Promise.all([...byContact.values()].map(async list => { const out: ('ok' | 'hold')[] = []; for (const row of list) { try { out.push(await deliver(row, config)); } catch (error) { console.error('WhatsApp send failed', row.id, error); await settle(row.id, row.attempts < MAX_ATTEMPTS ? { status: 'queued', sendAfter: new Date(Date.now() + retryDelay(row.attempts)), error: 'خطأ داخلي، يعيد لوحده' } : { status: 'failed', error: 'خطأ داخلي' }); } } return out; }));
    done.sent += rows.length;
    if (results.flat().includes('hold')) return { ...done, held: true };
    if (done.sent >= limit) break;
  }
  if (!ids && done.sent) { const health = await getHealth(); if (health && health.code !== -1) await setHealth(null); } // messages flow again
  return done;
}
/** How many messages are due now: lets the open admin panel push the queue if the every-minute job is not set up. */
export async function dueCount() {
  const [[r], [c]] = await Promise.all([db.select({ n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.status, 'queued'), lte(waMessages.sendAfter, new Date()), running)), db.select({ n: sql<number>`count(*)::int` }).from(waCampaigns).where(and(eq(waCampaigns.status, 'scheduled'), lte(waCampaigns.sendAt, new Date())))]);
  return (r?.n ?? 0) + (c?.n ?? 0);
}
/** Records what Meta says happened to a message. */
export async function applyStatus(u: { wamid: string; ours: number | null; status: 'sent' | 'delivered' | 'read' | 'failed'; at: Date; billable: boolean | null; category: string; code: number | null; error: string }, describe: (code: number | null, fallback: string) => string, kindOf: (code: number | null) => string) {
  const [row] = await db.select().from(waMessages).where(and(u.ours ? eq(waMessages.id, u.ours) : eq(waMessages.wamid, u.wamid), eq(waMessages.direction, 'out')));
  if (!row || (row.wamid && row.wamid !== u.wamid)) return; // an earlier attempt of the same message
  const billing = { ...(u.billable !== null ? { billable: u.billable } : {}), ...(u.category ? { category: u.category } : {}), wamid: u.wamid };
  if (!movesForward(row.status, u.status) && row.status !== 'queued') { if (u.billable !== null) await db.update(waMessages).set(billing).where(eq(waMessages.id, row.id)); return; }
  if (u.status === 'failed') {
    if (u.code === 131050) await db.update(waContacts).set({ marketing: 'no', marketingAt: new Date(), marketingSource: 'whatsapp' }).where(eq(waContacts.id, row.contactId));
    if (kindOf(u.code) === 'retry' && row.attempts < MAX_ATTEMPTS && (row.kind === 'event' || row.kind === 'campaign')) await db.update(waMessages).set({ status: 'queued', wamid: null, sendAfter: new Date(Date.now() + retryDelay(row.attempts)), errorCode: u.code, error: describe(u.code, u.error) }).where(eq(waMessages.id, row.id));
    else await db.update(waMessages).set({ ...billing, status: 'failed', errorCode: u.code, error: describe(u.code, u.error) }).where(and(eq(waMessages.id, row.id), ne(waMessages.status, 'read')));
    return;
  }
  await db.update(waMessages).set({ ...billing, status: u.status, errorCode: null, error: null, sentAt: row.sentAt ?? u.at, ...(u.status === 'delivered' ? { deliveredAt: u.at } : {}), ...(u.status === 'read' ? { readAt: u.at, deliveredAt: row.deliveredAt ?? u.at } : {}) }).where(eq(waMessages.id, row.id));
}
export { localPhone };
