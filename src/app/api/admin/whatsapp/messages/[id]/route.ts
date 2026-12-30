import { NextRequest, NextResponse } from 'next/server';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@/db';
import { waMessages } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { processQueue } from '@/lib/whatsapp/queue';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };
/** Tries a failed or dropped message again. */
export async function POST(_: NextRequest, { params }: Ctx) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number((await params).id);
  const [row] = Number.isInteger(id) ? await db.update(waMessages).set({ status: 'queued', attempts: 0, wamid: null, error: null, errorCode: null, sendAfter: new Date(), createdAt: new Date() }).where(and(eq(waMessages.id, id), eq(waMessages.direction, 'out'), inArray(waMessages.status, ['failed', 'skipped']))).returning({ id: waMessages.id }) : [];
  if (!row) return NextResponse.json({ error: 'هذه الرسالة ما تنعاد.' }, { status: 409 });
  await processQueue({ ids: [id] });
  const [now] = await db.select({ status: waMessages.status, error: waMessages.error }).from(waMessages).where(eq(waMessages.id, id));
  return ['failed', 'skipped'].includes(now.status) ? NextResponse.json({ error: now.error }, { status: 502 }) : NextResponse.json({ ok: true, status: now.status });
}
/** Cancels a message that is still waiting its turn. */
export async function DELETE(_: NextRequest, { params }: Ctx) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number((await params).id);
  const [row] = Number.isInteger(id) ? await db.update(waMessages).set({ status: 'skipped', error: `ألغاها ${actor.name}` }).where(and(eq(waMessages.id, id), eq(waMessages.status, 'queued'))).returning({ id: waMessages.id }) : [];
  return row ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'الرسالة انرسلت، ما تنلغي.' }, { status: 409 });
}
