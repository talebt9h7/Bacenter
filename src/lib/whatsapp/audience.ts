import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { customers, orders, products, waContacts, waMessages } from '@/db/schema';
import { consentSql } from './consent';
import type { Person } from './audience-rules';
import { CAMPAIGN_GAP_DAYS, toWaId } from './rules';

export * from './audience-rules';
/** Everyone the shop knows, with what decides whether an offer suits them. A few thousand rows at most, so it is worked out in memory. */
export async function loadPeople(): Promise<Person[]> {
  const [customerRows, contactRows, orderRows, productRows, recentRows] = await Promise.all([
    db.select({ phone: customers.phone, name: customers.name, governorate: customers.governorate, optIn: customers.marketingOptIn }).from(customers),
    db.select().from(waContacts),
    db.select({ phone: orders.phone, status: orders.status, items: orders.items, subtotal: orders.subtotalCents, discount: orders.discountCents, governorate: orders.governorate, createdAt: orders.createdAt }).from(orders).where(sql`${orders.source} <> 'wholesale'`),
    db.select({ id: products.id, category: products.category }).from(products),
    db.selectDistinct({ contactId: waMessages.contactId }).from(waMessages).where(sql`${waMessages.kind} = 'campaign' and ${waMessages.status} in ('queued','sending','accepted','sent','delivered','read') and coalesce(${waMessages.sentAt}, ${waMessages.sendAfter}) > now() at time zone 'utc' - ${CAMPAIGN_GAP_DAYS}::int * interval '1 day'`),
  ]);
  const category = new Map(productRows.map(p => [p.id, p.category])), recent = new Set(recentRows.map(r => r.contactId)), people = new Map<string, Person>();
  const get = (waId: string, name: string) => { let p = people.get(waId); if (!p) { p = { waId, contactId: null, name, consent: false, optedOut: false, refused: false, recent: false, open: false, orders: 0, spent: 0, last: null, governorate: '', cats: new Set() }; people.set(waId, p); } return p; };
  for (const c of customerRows) { const waId = toWaId(c.phone); if (!waId) continue; const p = get(waId, c.name); p.consent = c.optIn; p.governorate = c.governorate ?? ''; }
  for (const c of contactRows) {
    if (!c.phone && !c.bsuid) continue;
    const p = get(c.phone ?? `id:${c.bsuid}`, c.name);
    p.contactId = c.id; p.name ||= c.name; p.optedOut = c.optedOut; p.recent = recent.has(c.id);
    if (c.marketing) p.consent = c.marketing === 'yes';
    p.refused = c.marketing === 'no';
  }
  for (const o of orderRows) {
    const waId = toWaId(o.phone); if (!waId) continue;
    const p = get(waId, '');
    if (['pending', 'confirmed', 'processing', 'shipped'].includes(o.status)) p.open = true;
    if (o.status === 'cancelled' || o.status === 'returned') continue;
    p.orders += 1; p.spent += Math.max(0, o.subtotal - o.discount); p.governorate = o.governorate || p.governorate;
    if (!p.last || o.createdAt > p.last) p.last = o.createdAt;
    for (const i of (Array.isArray(o.items) ? o.items : []) as { productId?: string }[]) { const c = i.productId && category.get(i.productId); if (c) p.cats.add(c); }
  }
  return [...people.values()];
}
/** Checked again for each person at the moment of sending. */
export async function stillAgrees(contactId: number) {
  const [r] = await db.select({ ok: consentSql }).from(waContacts).leftJoin(customers, sql`${customers.phone} = '0' || substr(${waContacts.phone}, 4)`).where(eq(waContacts.id, contactId));
  return !!r?.ok;
}
