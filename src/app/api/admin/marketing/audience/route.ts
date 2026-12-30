import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { cleanAudience, loadPeople, reachOf } from '@/lib/whatsapp/audience';

export const dynamic = 'force-dynamic';
/** How many people a description reaches: { audience } → matched, agreed, ready. */
export async function POST(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { audience?: unknown };
  const { list, ...reach } = reachOf(await loadPeople(), cleanAudience(body.audience));
  void list;
  return NextResponse.json({ reach });
}
