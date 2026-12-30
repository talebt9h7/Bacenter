import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, waContacts, waMessages, waTemplates } from '@/db/schema';
import { baghdadDayKey, startOfBaghdadToday } from '@/lib/report-period';
import { getHealth, isConnected, type WaConfig } from './config';
import { localPhone, previewOf, windowOpen, WINDOW_MS, type WaEvent } from './rules';

/** What the settings page may see: whether keys exist, never the keys. */
export function publicConfig(c: WaConfig) {
  const { tokenSealed, appSecretSealed, workerSecret, ...rest } = c; void workerSecret;
  return { ...rest, hasToken: !!tokenSealed, hasSecret: !!appSecretSealed, connected: isConnected(c) };
}
export type PublicWaConfig = ReturnType<typeof publicConfig>;
export type TemplateRow = { id: number; version: number; name: string; body: string; category: string; status: string; reason: string };
/** Every version sent to Meta, newest first, by event. */
export async function templatesByEvent() {
  const rows = await db.select().from(waTemplates).orderBy(desc(waTemplates.version)), out: Partial<Record<WaEvent, TemplateRow[]>> = {};
  for (const r of rows) (out[r.event as WaEvent] ??= []).push({ id: r.id, version: r.version, name: r.name, body: r.body, category: r.category, status: r.status, reason: r.reason });
  return out;
}

const SENT = ['accepted', 'sent', 'delivered', 'read'];
/** This month's numbers (Baghdad) and anything that needs attention. */
export async function overview(config: WaConfig) {
  const today = startOfBaghdadToday(), day = Number(baghdadDayKey(today).slice(8)), monthStart = new Date(today.getTime() - (day - 1) * 86400e3);
  const n = (where: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${where}))::int`, s = waMessages.status;
  const [[m], [c], [late], health] = await Promise.all([
    db.select({
      sent: n(sql`${s} in ('accepted','sent','delivered','read')`), delivered: n(sql`${s} in ('delivered','read')`), read: n(sql`${s} = 'read'`), failed: n(sql`${s} = 'failed'`),
      marketing: n(sql`${waMessages.billable} and ${waMessages.category} = 'marketing'`), other: n(sql`${waMessages.billable} and ${waMessages.category} is distinct from 'marketing'`),
      confirmed: sql<number>`(count(distinct ${waMessages.orderId}) filter (where ${waMessages.action} = 'confirm'))::int`,
    }).from(waMessages).where(and(gte(waMessages.createdAt, monthStart), sql`${waMessages.type} <> 'reaction'`)),
    db.select({ waiting: sql<number>`(count(*) filter (where ${waContacts.unread} > 0))::int` }).from(waContacts),
    db.select({ n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(s, 'queued'), lt(waMessages.sendAfter, new Date(Date.now() - 5 * 60e3)))),
    getHealth(),
  ]);
  return { ...m, waiting: c.waiting, late: late.n, health, costUsd: m.marketing * config.rates.marketing + m.other * config.rates.utility };
}
export type Overview = Awaited<ReturnType<typeof overview>>;

export type ContactRow = { id: number; name: string; phone: string; username: string; unread: number; optedOut: boolean; preview: string; direction: string; at: string | null; open: boolean };
const contactRow = (c: typeof waContacts.$inferSelect): ContactRow => ({ id: c.id, name: c.name, phone: localPhone(c.phone ?? ''), username: c.username, unread: c.unread, optedOut: c.optedOut, preview: c.lastPreview, direction: c.lastDirection, at: c.lastMessageAt?.toISOString() ?? null, open: windowOpen(c.lastInboundAt) });
/** People who wrote to the shop. Searching also finds those who only received order updates. */
export async function listContacts({ query = '', waiting = false }: { query?: string; waiting?: boolean } = {}) {
  const q = query.trim(), digits = q.replace(/\D/g, '').replace(/^(00964|964|0)/, ''), like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
  const found = q ? or(ilike(waContacts.name, like), ilike(waContacts.username, like), ...(digits.length >= 4 ? [sql`${waContacts.phone} like ${`%${digits}%`}`] : []), sql`exists (select 1 from ${orders} o join ${waMessages} m on m.order_id = o.id where m.contact_id = ${waContacts.id} and o.reference ilike ${like})`) : or(isNotNull(waContacts.lastInboundAt), eq(waContacts.lastDirection, 'in'));
  const rows = await db.select().from(waContacts).where(and(found, waiting ? sql`${waContacts.unread} > 0` : undefined)).orderBy(sql`${waContacts.lastMessageAt} desc nulls last`).limit(100);
  return rows.map(contactRow);
}

export type MessageRow = { id: number; direction: 'in' | 'out'; kind: string; event: string | null; orderId: number | null; action: string | null; type: string; body: string; media: { mime: string; name?: string; voice?: boolean; seconds?: number } | null; status: string; error: string | null; sentBy: string | null; at: string; readAt: string | null; deliveredAt: string | null; sendAfter: string; quote?: Quote | null; reactions?: { mine: string; theirs: string }; product?: { image: string; url: string } | null };
export type Quote = { id: number; direction: 'in' | 'out'; type: string; body: string };
const messageRow = (m: typeof waMessages.$inferSelect): MessageRow => ({ id: m.id, direction: m.direction as 'in' | 'out', kind: m.kind, event: m.event, orderId: m.orderId, action: m.action, type: m.type, body: m.body, media: m.media ? { mime: m.media.mime, name: m.media.name, voice: m.media.voice, seconds: m.media.seconds } : null, status: m.status, error: m.error, sentBy: m.sentBy, at: (m.sentAt ?? m.createdAt).toISOString(), readAt: m.readAt?.toISOString() ?? null, deliveredAt: m.deliveredAt?.toISOString() ?? null, sendAfter: m.sendAfter.toISOString() });
export async function thread(contactId: number) {
  const [contact] = await db.select().from(waContacts).where(eq(waContacts.id, contactId));
  if (!contact) return null;
  const local = localPhone(contact.phone ?? '');
  const [messages, orderRows] = await Promise.all([
    db.select().from(waMessages).where(eq(waMessages.contactId, contactId)).orderBy(desc(waMessages.id)).limit(200),
    local ? db.select({ id: orders.id, reference: orders.reference, status: orders.status, total: orders.totalCents, createdAt: orders.createdAt, items: orders.items }).from(orders).where(eq(orders.phone, local)).orderBy(desc(orders.createdAt)).limit(5) : Promise.resolve([]),
  ]);
  const all = messages.reverse(), shown = all.filter(m => m.status !== 'skipped' && m.type !== 'reaction');
  // A reaction is a message of its own to WhatsApp; here it sits on the message it is about, and the newest one wins.
  const reactions = new Map<string, { mine: string; theirs: string }>();
  for (const m of all) if (m.type === 'reaction' && m.replyTo && !['failed', 'skipped'].includes(m.status)) reactions.set(m.replyTo, { ...(reactions.get(m.replyTo) ?? { mine: '', theirs: '' }), [m.direction === 'out' ? 'mine' : 'theirs']: m.body });
  const byWamid = new Map(shown.filter(m => m.wamid).map(m => [m.wamid!, m])), older = [...new Set(shown.map(m => m.replyTo).filter((w): w is string => !!w && !byWamid.has(w)))];
  if (older.length) for (const m of await db.select().from(waMessages).where(and(eq(waMessages.contactId, contactId), inArray(waMessages.wamid, older)))) byWamid.set(m.wamid!, m);
  const quoteOf = (w: string | null): Quote | null => { const m = w ? byWamid.get(w) : null; return m ? { id: m.id, direction: m.direction as 'in' | 'out', type: m.type, body: m.body.slice(0, 160) } : null; };
  return {
    contact: { ...contactRow(contact), windowUntil: contact.lastInboundAt ? new Date(contact.lastInboundAt.getTime() + WINDOW_MS).toISOString() : null },
    messages: shown.map(m => ({ ...messageRow(m), quote: quoteOf(m.replyTo), reactions: m.wamid ? reactions.get(m.wamid) : undefined, product: m.type === 'product' ? { image: m.data.image ?? '', url: m.data.url ?? '' } : null })),
    orders: orderRows.map(o => ({ id: o.id, reference: o.reference, status: o.status, total: o.total, at: o.createdAt.toISOString(), items: (o.items as { name: string; color?: string; quantity: number; image?: string | null }[]).slice(0, 4).map(i => ({ name: i.name, color: i.color ?? '', quantity: i.quantity, image: i.image ?? null })) })),
  };
}
export type Thread = NonNullable<Awaited<ReturnType<typeof thread>>>;

export type LogRow = MessageRow & { name: string; phone: string; contactId: number; reference: string | null };
export const LOG_PAGE = 50;
export async function messageLog({ state = 'all', page = 1 }: { state?: string; page?: number }) {
  const groups: Record<string, string[]> = { waiting: ['queued', 'sending'], sent: SENT, failed: ['failed'], skipped: ['skipped'] };
  const where = and(eq(waMessages.direction, 'out'), sql`${waMessages.kind} <> 'phone' and ${waMessages.type} <> 'reaction'`, groups[state] ? inArray(waMessages.status, groups[state]) : undefined);
  const [rows, counts] = await Promise.all([
    db.select({ m: waMessages, name: waContacts.name, phone: waContacts.phone, reference: orders.reference }).from(waMessages).innerJoin(waContacts, eq(waContacts.id, waMessages.contactId)).leftJoin(orders, eq(orders.id, waMessages.orderId)).where(where).orderBy(desc(waMessages.id)).limit(LOG_PAGE).offset((page - 1) * LOG_PAGE),
    db.select({ status: waMessages.status, n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.direction, 'out'), sql`${waMessages.kind} <> 'phone' and ${waMessages.type} <> 'reaction'`)).groupBy(waMessages.status),
  ]);
  const count = (list: string[]) => counts.filter(c => list.includes(c.status)).reduce((a, c) => a + c.n, 0);
  return { rows: rows.map(r => ({ ...messageRow(r.m), name: r.name, phone: localPhone(r.phone ?? ''), contactId: r.m.contactId, reference: r.reference })) as LogRow[], counts: { all: counts.reduce((a, c) => a + c.n, 0), ...Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, count(v)])) } as Record<string, number> };
}

/** An order's WhatsApp history, for the order page. */
export async function orderMessages(orderId: number) {
  const rows = await db.select().from(waMessages).where(eq(waMessages.orderId, orderId)).orderBy(asc(waMessages.id)).limit(50);
  return { messages: rows.map(messageRow), contactId: rows[0]?.contactId ?? null };
}
/** Which of these orders their customers confirmed, or asked to change, with a WhatsApp button. */
export async function orderAnswers(ids: number[]) {
  if (!ids.length) return new Map<number, string>();
  const rows = await db.select({ orderId: waMessages.orderId, action: waMessages.action }).from(waMessages).where(and(inArray(waMessages.orderId, ids), eq(waMessages.direction, 'in'), isNotNull(waMessages.action))).orderBy(asc(waMessages.id));
  return new Map(rows.map(r => [r.orderId!, r.action!])); // the last answer wins
}
export const unreadChats = async () => (await db.select({ n: sql<number>`count(*)::int` }).from(waContacts).where(sql`${waContacts.unread} > 0`))[0]?.n ?? 0;
/**
 * What an open admin page asks every few seconds: a short stamp that changes when anything in the chats does, and the newest
 * customer message for the alert. Reads the last 150 messages through the primary key, so it stays cheap as the table grows.
 */
export async function live() {
  const recent = db.select({ id: waMessages.id, status: waMessages.status }).from(waMessages).orderBy(desc(waMessages.id)).limit(150).as('recent');
  const [[m], [c], [latest]] = await Promise.all([
    db.select({ hash: sql<string>`coalesce(md5(string_agg(${recent.id} || ${recent.status}, ',' order by ${recent.id})), '')` }).from(recent),
    db.select({ unread: sql<number>`(count(*) filter (where ${waContacts.unread} > 0))::int`, total: sql<number>`coalesce(sum(${waContacts.unread}), 0)::int` }).from(waContacts),
    db.select({ id: waMessages.id, contactId: waMessages.contactId, type: waMessages.type, body: waMessages.body, at: waMessages.createdAt, name: waContacts.name, username: waContacts.username, phone: waContacts.phone, unread: waContacts.unread }).from(waMessages).innerJoin(waContacts, eq(waContacts.id, waMessages.contactId)).where(and(eq(waMessages.direction, 'in'), sql`${waMessages.type} <> 'reaction'`)).orderBy(desc(waMessages.id)).limit(1),
  ]);
  return { stamp: `${m.hash}.${c.total}`, unread: c.unread, latest: latest ? { id: latest.id, contactId: latest.contactId, name: latest.name || (latest.username ? `@${latest.username}` : localPhone(latest.phone ?? '')), text: previewOf(latest.type, latest.body).slice(0, 140), unread: latest.unread > 0 } : null };
}
export type Live = Awaited<ReturnType<typeof live>>;
