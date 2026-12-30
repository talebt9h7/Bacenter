import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { listContacts } from '@/lib/whatsapp/data';

export const dynamic = 'force-dynamic';
export async function GET(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const q = request.nextUrl.searchParams;
  return NextResponse.json({ contacts: await listContacts({ query: (q.get('q') ?? '').slice(0, 60), waiting: q.get('waiting') === '1' }) }, { headers: { 'Cache-Control': 'no-store' } });
}
