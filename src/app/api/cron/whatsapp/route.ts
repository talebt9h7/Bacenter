import { NextRequest, NextResponse } from 'next/server';
import { loadConfig } from '@/lib/whatsapp/config';
import { tick } from '@/lib/whatsapp/campaigns';
import { safeEqual } from '@/lib/whatsapp/rules';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
/** Called every minute by the database (docs/whatsapp-cron.sql): sends what is due and retries what failed. */
export async function POST(request: NextRequest) {
  const { workerSecret } = await loadConfig();
  if (!workerSecret || !safeEqual(request.headers.get('authorization') ?? '', `Bearer ${workerSecret}`)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json({ ok: true, ...(await tick({ limit: 60, budgetMs: 40_000 })) });
}
