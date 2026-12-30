import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, waContacts, waMessages } from '@/db/schema';
import { getConfig, isConnected, loadConfig } from './config';
import { findOrCreateContact } from './contacts';
import { processQueue } from './queue';
import { afterQuiet, EVENT_DEFS, STATUS_EVENT, toWaId, type WaEvent } from './rules';

/** Orders older than this get no automatic message: a late bookkeeping change is not news to the customer. */
const FRESH_DAYS = 14;

/**
 * Queues the message an order event deserves. Never throws and never blocks the order itself.
 * `force` is a staff member pressing "send again": it ignores the on/off switch and the once-only rule.
 */
export async function queueOrderEvent(orderId: number, event: WaEvent, opts: { force?: boolean; sentBy?: string } = {}): Promise<number | null> {
  try {
    const config = opts.force ? await loadConfig() : await getConfig();
    if (config.mode === 'off' || !isConnected(config) || (!opts.force && !config.events[event])) return null;
    const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
    if (!order || order.source === 'wholesale') return null;
    if (!opts.force && ((order.source !== 'website' && !config.includeManual) || Date.now() - order.createdAt.getTime() > FRESH_DAYS * 86400e3)) return null;
    const phone = toWaId(order.phone);
    if (!phone) return null;
    // In test mode customers' orders leave no trace at all.
    if (config.mode === 'test' && !config.testPhones.includes(phone)) return null;
    const instant = opts.force || event === 'order_received' || event === 'order_paid';
    const now = new Date(), sendAfter = instant ? now : afterQuiet(new Date(now.getTime() + config.delaySeconds * 1000), config.quiet);
    return await db.transaction(async tx => {
      const contact = await findOrCreateContact(tx, { phone });
      if (order.name && contact.name !== order.name) await tx.update(waContacts).set({ name: order.name }).where(eq(waContacts.id, contact.id));
      if (contact.optedOut) return null;
      // Someone typing another person's number into many orders must not turn the shop into a nuisance.
      if (!opts.force && event === 'order_received') {
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(waMessages).where(and(eq(waMessages.contactId, contact.id), eq(waMessages.event, event), gte(waMessages.createdAt, new Date(now.getTime() - 86400e3))));
        if (n >= 3) return null;
      }
      const values = { contactId: contact.id, direction: 'out', kind: 'event', event, orderId, status: 'queued', category: EVENT_DEFS[event].category.toLowerCase(), type: 'template', sentBy: opts.sentBy ?? null, sendAfter, createdAt: now };
      if (opts.force) { const [row] = await tx.insert(waMessages).values(values).returning({ id: waMessages.id }); return row.id; }
      // Once per order and event. A message that was dropped unsent (status changed and changed back) may be queued again.
      const [row] = await tx.insert(waMessages).values({ ...values, dedupeKey: `order:${orderId}:${event}` }).onConflictDoUpdate({ target: waMessages.dedupeKey, set: { status: 'queued', error: null, errorCode: null, attempts: 0, sendAfter, createdAt: now }, setWhere: sql`${waMessages.status} = 'skipped'` }).returning({ id: waMessages.id });
      return row?.id ?? null;
    });
  } catch (error) { console.error('WhatsApp event was not queued', orderId, event, error); return null; }
}
/** A new order: told at once. */
export async function announceOrder(orderId: number, event: WaEvent = 'order_received') {
  const id = await queueOrderEvent(orderId, event);
  if (id) await processQueue().catch(error => console.error('WhatsApp send failed', error));
}
/** An order moved to a new status in the admin. Waits the correction time first (see delaySeconds). */
export async function announceStatus(orderIds: number | number[], status: string) {
  const event = STATUS_EVENT[status];
  if (event) for (const id of Array.isArray(orderIds) ? orderIds : [orderIds]) await queueOrderEvent(id, event);
}
