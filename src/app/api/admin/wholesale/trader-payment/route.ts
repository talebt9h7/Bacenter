import { NextRequest, NextResponse } from 'next/server';
import { and, asc, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, wholesalePayments } from '@/db/schema';
import { logOrderEvent } from '@/lib/order-history';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/orders';
import { clearMemo } from '@/lib/memo-cache';

export const dynamic = 'force-dynamic';
/**
 * Money a trader hands over against their whole account. It settles their open invoices oldest first,
 * recording an ordinary payment on each invoice it touches, all in one transaction.
 */
export async function POST(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const amount = Math.round(Number(body.amount));
  if (!phone) return NextResponse.json({ error: 'رقم التاجر مطلوب.' }, { status: 400 });
  if (!Number.isInteger(amount) || amount <= 0) return NextResponse.json({ error: 'اكتب المبلغ المستلم.' }, { status: 400 });
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '';
  const account = body.account === 'master' || body.account === 'qaseh' ? body.account : 'cash';
  const result = await db.transaction(async tx => {
    const open = await tx.select({ id: orders.id, total: orders.totalCents, paid: orders.paidCents, reference: orders.reference }).from(orders)
      .where(and(eq(orders.source, 'wholesale'), eq(orders.phone, phone), sql`${orders.status} not in ('cancelled','returned')`, sql`${orders.totalCents} > ${orders.paidCents}`))
      .orderBy(asc(orders.createdAt), asc(orders.id)).for('update');
    const owed = open.reduce((t, o) => t + (o.total - o.paid), 0);
    if (!owed) return { error: 'هذا التاجر ما عليه دين.', status: 409 };
    if (amount > owed) return { error: `المبلغ أكبر من الدين. الدين الكلي ${owed.toLocaleString('en-US')} د.ع.`, status: 400 };
    let left = amount;
    const applied: { id: number; reference: string; amount: number; remaining: number }[] = [];
    for (const o of open) {
      if (!left) break;
      const part = Math.min(left, o.total - o.paid);
      left -= part;
      const paid = o.paid + part;
      await tx.insert(wholesalePayments).values({ orderId: o.id, amountIqd: part, note: note ? `دفعة على الحساب · ${note}` : 'دفعة على الحساب', account });
      await tx.update(orders).set({ paidCents: sql`${orders.paidCents} + ${part}`, paymentStatus: paid >= o.total ? 'paid' : 'partial', updatedAt: new Date() }).where(eq(orders.id, o.id));
      await logOrderEvent(tx, { orderId: o.id, type: 'payment', message: `Payment received on account · ${part} IQD` });
      applied.push({ id: o.id, reference: o.reference, amount: part, remaining: o.total - paid });
    }
    return { ok: true, applied, owed: owed - amount };
  });
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
  clearMemo('stats:');
  await logActivity('update', 'order', result.applied[0].id, `Wholesale account payment ${amount} IQD · ${phone} · ${result.applied.map(a => a.reference).join(', ')}`);
  return NextResponse.json(result);
}
