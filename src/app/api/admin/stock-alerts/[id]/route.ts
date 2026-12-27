import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { stockAlerts } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/orders';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };
const uniqueViolation = (e: unknown) => { const x = e as { code?: string; cause?: { code?: string } }; return x?.code === '23505' || x?.cause?.code === '23505'; };
/** Mark a request as contacted, or put it back on the waiting list. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number((await params).id);
  const body = await request.json().catch(() => ({}));
  if (!Number.isInteger(id) || !['waiting', 'contacted'].includes(body.status)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  try {
    const [row] = await db.update(stockAlerts).set({ status: body.status, contactedAt: body.status === 'contacted' ? new Date() : null }).where(eq(stockAlerts.id, id)).returning({ id: stockAlerts.id });
    if (!row) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  } catch (error) {
    if (uniqueViolation(error)) return NextResponse.json({ error: 'هذا الزبون عنده طلب جديد بالانتظار لنفس القطعة.' }, { status: 409 });
    throw error;
  }
  await logActivity('update', 'stock_alert', id, body.status);
  return NextResponse.json({ ok: true });
}
export async function DELETE(_: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number((await params).id);
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  await db.delete(stockAlerts).where(eq(stockAlerts.id, id));
  await logActivity('delete', 'stock_alert', id);
  return NextResponse.json({ ok: true });
}
