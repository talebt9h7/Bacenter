import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { PARTS, savePart } from '@/lib/whatsapp/keep';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
/** One part of a file bigger than a single request may carry. The message route puts the parts together and deletes them. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await params, part = Number(request.nextUrl.searchParams.get('part'));
  if (!/^[0-9a-f-]{36}$/.test(id) || !Number.isInteger(part) || part < 0 || part >= PARTS) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  return await savePart(id, part, Buffer.from(await request.arrayBuffer())) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: 'الملف كبير.' }, { status: 413 });
}
