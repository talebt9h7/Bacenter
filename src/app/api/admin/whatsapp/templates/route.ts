import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/activity-log';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';
import { templatesByEvent } from '@/lib/whatsapp/data';
import { EVENT_DEFS, EVENTS, isEvent } from '@/lib/whatsapp/rules';
import { submitTemplate, syncTemplates } from '@/lib/whatsapp/templates';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
/** ?sync=1 asks Meta for the latest review results first. */
export async function GET(request: NextRequest) {
  if (!(await requireAdminSection('configuration', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const config = await loadConfig();
  const sync = request.nextUrl.searchParams.get('sync') && isConnected(config) ? await syncTemplates(config) : { ok: true as const };
  return NextResponse.json({ templates: await templatesByEvent(), ...(sync.ok ? {} : { error: sync.error }) }, { status: sync.ok ? 200 : 502 });
}
/** Sends one text ({ event, body }) or every text that was never sent ({ all: true }) to Meta for approval. */
export async function POST(request: NextRequest) {
  const actor = await requireAdminSection('configuration', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const config = await loadConfig();
  if (!isConnected(config)) return NextResponse.json({ error: 'اربط الرقم أول.' }, { status: 400 });
  const body = await request.json().catch(() => ({})) as { event?: unknown; body?: unknown; all?: unknown };
  if (body.all) {
    const now = await templatesByEvent(), failed: string[] = []; let sent = 0;
    for (const event of EVENTS) if (!now[event]?.length) { const r = await submitTemplate(config, event, EVENT_DEFS[event].body); if (r.ok) sent++; else failed.push(`${EVENT_DEFS[event].ar}: ${r.error}`); }
    if (sent) await logActivity(actor, 'submit', 'whatsapp_template', undefined, `${sent}`);
    return NextResponse.json({ sent, templates: await templatesByEvent(), ...(failed.length ? { error: failed.join('\n') } : {}) }, { status: failed.length && !sent ? 400 : 200 });
  }
  if (!isEvent(body.event) || typeof body.body !== 'string') return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  const r = await submitTemplate(config, body.event, body.body);
  if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
  await logActivity(actor, 'submit', 'whatsapp_template', r.template.name);
  return NextResponse.json({ sent: 1, templates: await templatesByEvent() });
}
