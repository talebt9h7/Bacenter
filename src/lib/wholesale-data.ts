import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, wholesalePayments } from '@/db/schema';

export type WholesaleLine = { productId: string; variantId: number; name: string; nameAr?: string; color: string; colorAr?: string; quantity: number; unitPrice: number; listPrice: number; image: string | null };
export type WholesaleInvoice = { id: number; reference: string; name: string; phone: string; city: string; shop: string; payment: 'cash' | 'credit'; status: string; paymentStatus: string; subtotal: number; discount: number; total: number; paid: number; remaining: number; profit: number; createdAt: string; updatedAt: string; note: string | null; items: WholesaleLine[]; payments: { id: number; amount: number; note: string | null; createdAt: string }[] };

function toInvoice(o: typeof orders.$inferSelect, payments: (typeof wholesalePayments.$inferSelect)[]): WholesaleInvoice {
  const address = (o.address ?? {}) as { city?: string; line1?: string };
  const items = (Array.isArray(o.items) ? o.items : []) as WholesaleLine[];
  const void_ = o.status === 'cancelled' || o.status === 'returned';
  return { id: o.id, reference: o.reference, name: o.name, phone: o.phone, city: address.city ?? '', shop: address.line1 ?? '', payment: o.paymentMethod === 'credit' ? 'credit' : 'cash', status: o.status, paymentStatus: o.paymentStatus, subtotal: o.subtotalCents, discount: o.discountCents, total: o.totalCents, paid: o.paidCents, remaining: void_ ? 0 : Math.max(0, o.totalCents - o.paidCents), profit: o.profitIqd ?? 0, createdAt: o.createdAt.toISOString(), updatedAt: o.updatedAt.toISOString(), note: o.customerNote, items: items.map(i => ({ ...i, listPrice: i.listPrice ?? i.unitPrice, image: i.image ?? null })), payments: payments.map(p => ({ id: p.id, amount: p.amountIqd, note: p.note, createdAt: p.createdAt.toISOString() })) };
}

export async function listWholesale(limit = 300): Promise<WholesaleInvoice[]> {
  const rows = await db.select().from(orders).where(eq(orders.source, 'wholesale')).orderBy(desc(orders.createdAt)).limit(limit);
  const pays = rows.length ? await db.select().from(wholesalePayments).where(inArray(wholesalePayments.orderId, rows.map(r => r.id))) : [];
  return rows.map(r => toInvoice(r, pays.filter(p => p.orderId === r.id)));
}
export async function getWholesale(id: number) {
  const [row] = await db.select().from(orders).where(and(eq(orders.id, id), eq(orders.source, 'wholesale')));
  if (!row) return null;
  const pays = await db.select().from(wholesalePayments).where(eq(wholesalePayments.orderId, id));
  return toInvoice(row, pays);
}

/** One trader who still owes money, across every wholesale invoice (not only the loaded 300). */
export type Debtor = { phone: string; name: string; shop: string; city: string; invoices: number; openInvoices: number; total: number; paid: number; owed: number; oldestOpen: string | null; lastInvoice: string; lastPayment: string | null };

export async function wholesaleDebtors(): Promise<Debtor[]> {
  const live = and(eq(orders.source, 'wholesale'), sql`${orders.status} not in ('cancelled','returned')`);
  const rows = await db.select({
    phone: orders.phone,
    name: sql<string>`(array_agg(${orders.name} order by ${orders.createdAt} desc))[1]`,
    shop: sql<string>`coalesce((array_agg(${orders.address}->>'line1' order by ${orders.createdAt} desc))[1], '')`,
    city: sql<string>`coalesce((array_agg(${orders.address}->>'city' order by ${orders.createdAt} desc))[1], '')`,
    invoices: sql<number>`count(*)::int`,
    openInvoices: sql<number>`count(*) filter (where ${orders.totalCents} > ${orders.paidCents})::int`,
    total: sql<number>`coalesce(sum(${orders.totalCents}),0)::bigint`,
    paid: sql<number>`coalesce(sum(least(${orders.paidCents}, ${orders.totalCents})),0)::bigint`,
    owed: sql<number>`coalesce(sum(greatest(${orders.totalCents} - ${orders.paidCents}, 0)),0)::bigint`,
    oldestOpen: sql<string | null>`min(${orders.createdAt}) filter (where ${orders.totalCents} > ${orders.paidCents})`,
    lastInvoice: sql<string>`max(${orders.createdAt})`,
    lastPayment: sql<string | null>`(select max(p.created_at) from wholesale_payments p join orders o2 on o2.id = p.order_id where o2.phone = ${orders.phone} and o2.source = 'wholesale')`,
  }).from(orders).where(live).groupBy(orders.phone);
  const iso = (v: string | Date | null) => v ? new Date(v).toISOString() : null;
  return rows.map(r => ({ ...r, total: Number(r.total), paid: Number(r.paid), owed: Number(r.owed), oldestOpen: iso(r.oldestOpen), lastInvoice: iso(r.lastInvoice)!, lastPayment: iso(r.lastPayment) }))
    .filter(r => r.owed > 0).sort((a, b) => b.owed - a.owed);
}

/** Every wholesale invoice for one phone, oldest first, with its payments: the trader's account statement. */
export async function traderStatement(phone: string): Promise<WholesaleInvoice[]> {
  const rows = await db.select().from(orders).where(and(eq(orders.source, 'wholesale'), eq(orders.phone, phone))).orderBy(asc(orders.createdAt));
  const pays = rows.length ? await db.select().from(wholesalePayments).where(inArray(wholesalePayments.orderId, rows.map(r => r.id))).orderBy(asc(wholesalePayments.createdAt)) : [];
  return rows.map(r => toInvoice(r, pays.filter(p => p.orderId === r.id)));
}
