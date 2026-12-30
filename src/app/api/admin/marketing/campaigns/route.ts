import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/activity-log';
import { CampaignError, saveCampaign } from '@/lib/whatsapp/campaigns';

export const dynamic = 'force-dynamic';
export async function POST(request: NextRequest) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const c = await saveCampaign(null, await request.json().catch(() => ({})), actor.name);
    await logActivity(actor, 'create', 'whatsapp_campaign', String(c.id), c.name);
    return NextResponse.json({ campaign: c }, { status: 201 });
  } catch (error) { if (error instanceof CampaignError) return NextResponse.json({ error: error.message }, { status: 400 }); throw error; }
}
