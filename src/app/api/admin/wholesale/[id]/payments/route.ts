import { NextRequest, NextResponse } from 'next/server';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, wholesalePayments } from '@/db/schema';
import { logOrderEvent } from '@/lib/order-history';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/orders';
import { correctWholesalePayment } from '@/lib/wholesale-payment-edit';
import { WholesaleEditError } from '@/lib/wholesale-edit';
import { clearMemo } from '@/lib/memo-cache';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };
/** Records money received against a credit (آجل) wholesale invoice. */
export async function POST(request: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number((await params).id);
  const body = await request.json().catch(() => ({}));
  const amount = Math.round(Number(body.amount));
  if (!Number.isInteger(amount) || amount <= 0) return NextResponse.json({ error: 'Enter the amount received.' }, { status: 400 });
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : null;
  const result = await db.transaction(async tx => {
    const [order] = await tx.select().from(orders).where(and(eq(orders.id, id), eq(orders.source, 'wholesale'))).for('update');
    if (!order) return { error: 'Invoice not found.', status: 404 };
    if (order.status === 'cancelled' || order.status === 'returned') return { error: 'This invoice was cancelled.', status: 409 };
    const remaining = order.totalCents - order.paidCents;
    if (remaining <= 0) return { error: 'This invoice is already paid in full.', status: 409 };
    if (amount > remaining) return { error: `Only ${remaining.toLocaleString('en-US')} IQD is still owed on this invoice.`, status: 400 };
    await tx.insert(wholesalePayments).values({ orderId: id, amountIqd: amount, note, account: body.account === 'master' || body.account === 'qaseh' ? body.account : 'cash' });
    const paid = order.paidCents + amount;
    await tx.update(orders).set({ paidCents: sql`${orders.paidCents} + ${amount}`, paymentStatus: paid >= order.totalCents ? 'paid' : 'partial', updatedAt: new Date() }).where(eq(orders.id, id));
    await logOrderEvent(tx, { orderId: id, type: 'payment', message: `Payment received · ${amount} IQD` }, { before: order });
    return { ok: true, paid, remaining: order.totalCents - paid, reference: order.reference };
  });
  if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
  await logActivity('update', 'order', id, `Wholesale payment ${amount} IQD · ${result.reference}`);
  return NextResponse.json(result);
}

/** Correct a receipt while retaining its identity, original date and an audit trail. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const result = await correctWholesalePayment(Number((await params).id), await request.json().catch(() => null));
    clearMemo('stats:');
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof WholesaleEditError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error('Wholesale payment correction failed', error);
    return NextResponse.json({ error: 'تعذر تصحيح الدفعة. لم يتم تغيير السجل.' }, { status: 500 });
  }
}
