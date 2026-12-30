import { NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { live } from '@/lib/whatsapp/data';

export const dynamic = 'force-dynamic';
/** Asked every few seconds by an open admin page: has anything changed in the chats? */
export async function GET() {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return NextResponse.json(await live(), { headers: { 'Cache-Control': 'no-store' } });
}
