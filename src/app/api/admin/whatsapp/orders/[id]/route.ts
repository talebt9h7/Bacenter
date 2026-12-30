import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { orderMessages } from '@/lib/whatsapp/data';
import { queueOrderEvent } from '@/lib/whatsapp/events';
import { processQueue } from '@/lib/whatsapp/queue';
import { isEvent } from '@/lib/whatsapp/rules';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };
export async function GET(_: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return NextResponse.json(await orderMessages(Number((await params).id) || 0), { headers: { 'Cache-Control': 'no-store' } });
}
/** Sends an order's message by hand ({ event }), even if it was sent before. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const orderId = Number((await params).id), { event } = await request.json().catch(() => ({}));
  if (!Number.isInteger(orderId) || !isEvent(event) || event === 'back_in_stock') return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const id = await queueOrderEvent(orderId, event, { force: true, sentBy: actor.name });
  if (!id) return NextResponse.json({ error: 'ما انرسلت: واتساب متوقف، أو الزبون أوقف الرسائل، أو رقمه غير صالح.' }, { status: 409 });
  await processQueue({ ids: [id] });
  const data = await orderMessages(orderId), row = data.messages.find(m => m.id === id);
  return row && ['failed', 'skipped'].includes(row.status) ? NextResponse.json({ ...data, error: row.error }, { status: 502 }) : NextResponse.json(data, { status: 201 });
}
