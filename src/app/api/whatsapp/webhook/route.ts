import { after, NextRequest, NextResponse } from 'next/server';
import { loadConfig, secretsOf } from '@/lib/whatsapp/config';
import { applyWebhook } from '@/lib/whatsapp/inbound';
import { readWebhook, safeEqual, validSignature } from '@/lib/whatsapp/rules';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;
const MAX_BODY = 3 * 1024 * 1024;

/** Meta checks the address once, when it is added in the app dashboard. */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams, config = await loadConfig();
  if (q.get('hub.mode') === 'subscribe' && config.verifyToken && safeEqual(q.get('hub.verify_token') ?? '', config.verifyToken)) return new NextResponse((q.get('hub.challenge') ?? '').replace(/[^\w-]/g, ''), { headers: { 'Content-Type': 'text/plain' } });
  return new NextResponse('Forbidden', { status: 403 });
}
/** Customer messages and delivery updates. Only requests signed with our app secret are read. */
export async function POST(request: NextRequest) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return new NextResponse('Too large', { status: 413 });
  const raw = await request.text(), config = await loadConfig();
  if (raw.length > MAX_BODY || !validSignature(raw, request.headers.get('x-hub-signature-256'), secretsOf(config).appSecret)) return new NextResponse('Forbidden', { status: 403 });
  let json: unknown;
  try { json = JSON.parse(raw); } catch { return new NextResponse('Bad request', { status: 400 }); }
  try {
    const jobs = await applyWebhook(readWebhook(json, config.phoneNumberId), config);
    // Meta is answered first; replies and alerts follow.
    if (jobs.length) after(async () => { for (const job of jobs) await job().catch(error => console.error('WhatsApp follow-up failed', error)); });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('WhatsApp webhook failed', error);
    return NextResponse.json({ ok: false }, { status: 500 }); // Meta tries again; nothing is stored twice
  }
}
