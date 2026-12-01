import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { traderStatement } from '@/lib/wholesale-data';

export const dynamic = 'force-dynamic';
/** A trader's full account: every wholesale invoice on their phone, with payments. */
export async function GET(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const phone = request.nextUrl.searchParams.get('phone')?.trim() ?? '';
  if (!phone) return NextResponse.json({ error: 'رقم التاجر مطلوب.' }, { status: 400 });
  return NextResponse.json({ invoices: await traderStatement(phone) });
}
