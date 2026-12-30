import { and, eq, inArray } from 'drizzle-orm';
import { NextRequest, NextResponse, after } from 'next/server';
import { db } from '@/db';
import { waCampaigns } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/activity-log';
import { CampaignError, campaignView, copyCampaign, getCampaign, resumeCampaign, saveCampaign, scheduleCampaign, startCampaign, stopCampaign, submitCampaign, testCampaign, tick } from '@/lib/whatsapp/campaigns';
import { loadConfig } from '@/lib/whatsapp/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Context = { params: Promise<{ id: string }> };
const idOf = async (c: Context) => { const id = Number((await c.params).id); return Number.isInteger(id) && id > 0 && id < 2 ** 31 ? id : 0; };
const reply = async (id: number, extra: Record<string, unknown> = {}) => { const view = await campaignView(id); return view ? NextResponse.json({ ...view, ...extra }) : NextResponse.json({ error: 'الحملة غير موجودة.' }, { status: 404 }); };

export async function GET(_: NextRequest, context: Context) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  return reply(await idOf(context));
}
export async function PUT(request: NextRequest, context: Context) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = await idOf(context);
  if (!(await getCampaign(id))) return NextResponse.json({ error: 'الحملة غير موجودة.' }, { status: 404 });
  try { await saveCampaign(id, await request.json().catch(() => ({})), actor.name); return reply(id); }
  catch (error) { if (error instanceof CampaignError) return NextResponse.json({ error: error.message }, { status: 400 }); throw error; }
}
/** { action: submit | test | start | schedule (at) | unschedule | pause | resume | stop | copy } */
export async function POST(request: NextRequest, context: Context) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = await idOf(context), c = await getCampaign(id), body = await request.json().catch(() => ({})) as { action?: unknown; at?: unknown };
  if (!c) return NextResponse.json({ error: 'الحملة غير موجودة.' }, { status: 404 });
  const config = await loadConfig(), action = String(body.action ?? '');
  try {
    let extra: Record<string, unknown> = {};
    if (action === 'submit') await submitCampaign(config, c);
    else if (action === 'test') extra = { phone: await testCampaign(config, c) };
    else if (action === 'start') { extra = { count: await startCampaign(config, id) }; after(() => tick({ limit: 20, budgetMs: 30_000 }).then(() => {}).catch(error => console.error('Campaign send failed', error))); }
    else if (action === 'schedule') await scheduleCampaign(config, id, new Date(typeof body.at === 'string' ? body.at : NaN));
    else if (action === 'unschedule') await scheduleCampaign(config, id, null);
    else if (action === 'pause') { const [r] = await db.update(waCampaigns).set({ status: 'paused', reason: `أوقفها ${actor.name} مؤقتاً`, updatedAt: new Date() }).where(and(eq(waCampaigns.id, id), eq(waCampaigns.status, 'sending'))).returning({ id: waCampaigns.id }); if (!r) throw new CampaignError('الحملة ما تنرسل هسه.'); }
    else if (action === 'resume') await resumeCampaign(id);
    else if (action === 'stop') await stopCampaign(id, actor.name);
    else if (action === 'copy') { const n = await copyCampaign(id, actor.name); extra = { id: n.id }; }
    else return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    if (action !== 'test') await logActivity(actor, action, 'whatsapp_campaign', String(id), c.name);
    return reply(id, extra);
  } catch (error) { if (error instanceof CampaignError) return NextResponse.json({ error: error.message }, { status: 400 }); throw error; }
}
/** Only campaigns nobody received can be deleted; the others keep their results. */
export async function DELETE(_: NextRequest, context: Context) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const [c] = await db.delete(waCampaigns).where(and(eq(waCampaigns.id, await idOf(context)), inArray(waCampaigns.status, ['draft', 'rejected', 'review', 'ready']))).returning({ id: waCampaigns.id, name: waCampaigns.name });
  if (!c) return NextResponse.json({ error: 'هذه الحملة وصلت لزباين، فتبقى بالسجل.' }, { status: 400 });
  await logActivity(actor, 'delete', 'whatsapp_campaign', String(c.id), c.name);
  return NextResponse.json({ ok: true });
}
