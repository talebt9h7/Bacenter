/**
 * Where the money of delivered sales is, for the same orders the revenue counts (delivered in the period).
 *
 * "Due" is what the store itself gets from an order: its total, minus the courier's fee, minus the
 * payment gateway's commission. The delivery charge the courier keeps never appears as store money.
 *   due = received + with the courier + needs review + wholesale credit + awaiting transfer
 * and, for a courier fee equal to the delivery charge or higher, due = revenue − delivery cost − gateway fee,
 * which ties this section to the profit statement (scripts/finance-test.cjs checks both).
 */
import { deliveryMoney } from './finance';

export type CollectionOrder = {
  id: number; source: string; paymentMethod: string; paymentStatus: string; totalCents: number; paidCents: number;
  shippingCents: number; courierFeeIqd: number | null; fulfillment: string; gatewayFeeIqd: number; items: unknown;
};
export type MoneyPlace = 'received' | 'courier' | 'review' | 'credit' | 'transfer';
export const MONEY_PLACES: MoneyPlace[] = ['received', 'courier', 'review', 'credit', 'transfer'];

/** What the store gets from one delivered order. */
export const storeDue = (o: CollectionOrder) => o.totalCents - deliveryMoney(o).fee - Math.max(0, o.gatewayFeeIqd || 0);

/** Splits one delivered order's money by where it is now. `review` holds orders with an open statement difference. */
export function splitOrder(o: CollectionOrder, review: Set<number>): Partial<Record<MoneyPlace, number>> {
  const due = storeDue(o);
  if (o.source === 'wholesale') {
    // An invoice lowered after it was paid can hold more than its total; the extra is not a sale.
    const received = Math.min(due, Math.max(0, o.paidCents));
    return { received, credit: due - received };
  }
  if (o.paymentStatus === 'paid') return { received: due };
  if (review.has(o.id)) return { review: due };
  if (o.paymentMethod === 'cod' && o.fulfillment === 'courier') return { courier: due };
  return { transfer: due };
}

export function collectionSummary(orders: CollectionOrder[], review: Set<number> = new Set()) {
  const places = Object.fromEntries(MONEY_PLACES.map(key => [key, { orders: 0, amount: 0 }])) as Record<MoneyPlace, { orders: number; amount: number }>;
  const methods = new Map<string, { method: string; orders: number; due: number; received: number }>();
  let due = 0, overpaid = 0;
  for (const o of orders) {
    const split = splitOrder(o, review), orderDue = storeDue(o);
    due += orderDue;
    if (o.source === 'wholesale') overpaid += Math.max(0, o.paidCents - o.totalCents);
    for (const key of MONEY_PLACES) { const amount = split[key]; if (amount) { places[key].orders++; places[key].amount += amount; } }
    const method = o.source === 'wholesale' ? 'credit' : o.paymentMethod;
    const row = methods.get(method) ?? { method, orders: 0, due: 0, received: 0 };
    row.orders++; row.due += orderDue; row.received += split.received ?? 0; methods.set(method, row);
  }
  const received = places.received.amount;
  return { due, received, remaining: due - received, ratio: due ? received / due : 0, overpaid, places, methods: [...methods.values()].sort((a, b) => b.due - a.due) };
}
export type CollectionSummary = ReturnType<typeof collectionSummary>;
