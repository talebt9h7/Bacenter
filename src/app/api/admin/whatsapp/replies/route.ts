import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { loadReplies, saveReplies, suggestedReplies } from '@/lib/whatsapp/replies';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return NextResponse.json({ replies: await loadReplies(), ...(request.nextUrl.searchParams.has('suggest') ? { suggested: await suggestedReplies() } : {}) }, { headers: { 'Cache-Control': 'no-store' } });
}
export async function PUT(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await request.json().catch(() => null);
  if (!Array.isArray(body?.replies)) return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  return NextResponse.json({ replies: await saveReplies(body.replies) });
}
