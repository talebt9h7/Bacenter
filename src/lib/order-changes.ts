/** What changed between two versions of an order. No database access: shared by the server and the order page. */

/** One changed field. `item` changes also say which product line, and what happened to it. */
export type OrderChange = { field: string; from: string | number | null; to: string | number | null; item?: string };
export type ActorType = 'owner' | 'user' | 'customer' | 'system';

type Line = { variantId: number; name: string; color?: string | null; quantity: number; unitPrice?: number | null };
type Value = string | number | null | undefined;
export type OrderLike = {
  status: string; name: string; phone: string; email: string; governorate: string; address: unknown; items: unknown;
  source: string; sourceNote: string | null; discountCents: number; shippingCents: number; totalCents: number;
  paymentMethod: string; paymentStatus: string; paidCents: number; paidTo: string | null;
  fulfillment: string; courierId: number | null; courierFeeIqd: number | null; settlementId: number | null;
  trackingNumber: string | null; customerNote: string | null; adminNote: string | null;
};

const clean = (v: Value) => v === undefined || v === '' ? null : v;

function lines(value: unknown) {
  const out = new Map<number, { label: string; quantity: number; prices: number[] }>();
  for (const l of (Array.isArray(value) ? value : []) as Line[]) {
    const row = out.get(l.variantId) ?? { label: l.color ? `${l.name} (${l.color})` : l.name, quantity: 0, prices: [] };
    row.quantity += Number(l.quantity || 0);
    const price = Number(l.unitPrice ?? 0);
    if (!row.prices.includes(price)) row.prices.push(price);
    out.set(l.variantId, row);
  }
  return out;
}
const priceOf = (prices: number[]) => prices.length === 1 ? prices[0] : [...prices].sort((a, b) => a - b).map(p => p.toLocaleString('en-US')).join(' + ');

/** Changed fields in reading order. Couriers are compared by id; the caller turns ids into names. */
export function diffOrder(before: OrderLike, after: OrderLike): OrderChange[] {
  const changes: OrderChange[] = [];
  const add = (field: string, a: Value, b: Value) => { const from = clean(a), to = clean(b); if (from !== to) changes.push({ field, from, to }); };
  add('status', before.status, after.status);

  const was = lines(before.items), now = lines(after.items);
  for (const [id, l] of was) {
    const next = now.get(id);
    if (!next) { changes.push({ field: 'itemRemoved', from: l.quantity, to: null, item: l.label }); continue; }
    if (next.quantity !== l.quantity) changes.push({ field: 'itemQuantity', from: l.quantity, to: next.quantity, item: l.label });
    const from = priceOf(l.prices), to = priceOf(next.prices);
    if (from !== to) changes.push({ field: 'itemPrice', from, to, item: l.label });
  }
  for (const [id, l] of now) if (!was.has(id)) changes.push({ field: 'itemAdded', from: null, to: l.quantity, item: l.label }, { field: 'itemPrice', from: null, to: priceOf(l.prices), item: l.label });

  add('discount', before.discountCents, after.discountCents);
  add('shipping', before.shippingCents, after.shippingCents);
  add('total', before.totalCents, after.totalCents);
  add('paymentMethod', before.paymentMethod, after.paymentMethod);
  add('paymentStatus', before.paymentStatus, after.paymentStatus);
  add('paid', before.paidCents, after.paidCents);
  add('paidTo', before.paidTo, after.paidTo);
  add('fulfillment', before.fulfillment, after.fulfillment);
  add('courier', before.courierId, after.courierId);
  add('courierFee', before.courierFeeIqd, after.courierFeeIqd);
  add('settlement', before.settlementId, after.settlementId);
  add('tracking', before.trackingNumber, after.trackingNumber);

  const a = (before.address ?? {}) as Record<string, string | undefined>, b = (after.address ?? {}) as Record<string, string | undefined>;
  add('name', before.name, after.name);
  add('phone', before.phone, after.phone);
  add('altPhone', a.altPhone, b.altPhone);
  add('email', before.email, after.email);
  if (before.governorate !== after.governorate) add('governorate', a.governorateAr || before.governorate, b.governorateAr || after.governorate);
  add('city', a.city, b.city);
  add('address', a.line1, b.line1);
  add('landmark', a.landmark, b.landmark);
  add('source', before.source, after.source);
  add('sourceNote', before.sourceNote, after.sourceNote);
  add('customerNote', before.customerNote, after.customerNote);
  add('adminNote', before.adminNote, after.adminNote);
  return changes;
}
