import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { logActivity } from '@/lib/activity-log';
import { graph } from '@/lib/whatsapp/client';
import { canEncrypt, ensureConfig, loadConfig, saveConfig, sealSecret, setHealth, type WaConfig } from '@/lib/whatsapp/config';
import { publicConfig } from '@/lib/whatsapp/data';
import { EVENTS, toWaId } from '@/lib/whatsapp/rules';

export const dynamic = 'force-dynamic';
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET() {
  if (!(await requireAdminSection('configuration', 'view'))) return bad('Forbidden', 403);
  const config = publicConfig(await ensureConfig());
  return NextResponse.json({ config: (await requireAdminSection('configuration', 'manage')) ? config : { ...config, verifyToken: '' } });
}
/** Connects the store's number: the keys are checked with Meta first and only saved if they work. */
export async function POST(request: NextRequest) {
  const actor = await requireAdminSection('configuration', 'manage');
  if (!actor) return bad('Forbidden', 403);
  if (!canEncrypt()) return bad('ADMIN_SESSION_SECRET ناقص من إعدادات الاستضافة، وبدونه ما نكدر نشفّر المفاتيح.');
  const body = await request.json().catch(() => ({})) as Record<string, unknown>, current = await ensureConfig();
  const text = (k: string, max: number) => typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max) : '';
  const phoneNumberId = text('phoneNumberId', 30), wabaId = text('wabaId', 30), token = text('token', 600), appSecret = text('appSecret', 80);
  if (!/^\d{8,20}$/.test(phoneNumberId)) return bad('Phone number ID أرقام بس (مثل 1259104337277860). مو رقم الهاتف نفسه.');
  if (!/^\d{8,20}$/.test(wabaId)) return bad('WhatsApp Business Account ID أرقام بس.');
  if (token && !/^[A-Za-z0-9_|-]{40,600}$/.test(token)) return bad('Access token شكله غلط. ينسخ كامل من Meta ويبدي عادة بـ EAA.');
  if (appSecret && !/^[a-f0-9]{32}$/i.test(appSecret)) return bad('App secret لازم 32 حرف ورقم.');
  const trial: WaConfig = { ...current, phoneNumberId, wabaId, tokenSealed: token ? sealSecret(token) : current.tokenSealed, appSecretSealed: appSecret ? sealSecret(appSecret) : current.appSecretSealed };
  if (!trial.tokenSealed || !trial.appSecretSealed) return bad('ادخل Access token و App secret.');
  const phone = await graph<{ display_phone_number?: string; verified_name?: string }>(trial, `${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`);
  if (!phone.ok) return bad(/appsecret_proof/i.test(phone.detail) ? 'App secret غلط، أو تابع لتطبيق غير التطبيق اللي طلع منه الـ token.' : phone.code === 190 ? 'Access token منتهي أو غلط.' : `ما كدرنا نوصل للرقم: ${phone.error}. تأكد من Phone number ID وصلاحيات المفتاح.`);
  // The number must belong to the account the texts are submitted to.
  const numbers = await graph<{ data?: { id: string }[] }>(trial, `${wabaId}/phone_numbers?fields=id&limit=100`);
  if (!numbers.ok) return bad(`ما كدرنا نوصل لحساب واتساب: ${numbers.error}. تأكد من WhatsApp Business Account ID وصلاحية whatsapp_business_management.`);
  if (!(numbers.data.data ?? []).some(n => n.id === phoneNumberId)) return bad('الرقم مو تابع لهذا الحساب. تأكد إن الرقمين من نفس الصفحة بـ Meta.');
  const subscribed = await graph(trial, `${wabaId}/subscribed_apps`, { method: 'POST' });
  if (!subscribed.ok) return bad(`ما كدرنا نفعّل استلام الرسائل: ${subscribed.error}.`);
  const saved = await saveConfig({ ...trial, displayPhone: phone.data.display_phone_number ?? '', verifiedName: phone.data.verified_name ?? '', connectedAt: new Date().toISOString() });
  await setHealth(null);
  await logActivity(actor, 'connect', 'whatsapp', undefined, `${saved.displayPhone} · ${saved.verifiedName}`);
  return NextResponse.json({ config: publicConfig(saved) });
}
/** Mode, automatic messages and their rules. Keys are not touched here. */
export async function PUT(request: NextRequest) {
  const actor = await requireAdminSection('configuration', 'manage');
  if (!actor) return bad('Forbidden', 403);
  const b = await request.json().catch(() => ({})) as Partial<WaConfig>, c = await loadConfig();
  const int = (v: unknown, min: number, max: number, or: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : or; };
  const rate = (v: unknown, or: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1 ? n : or; };
  const next: WaConfig = { ...c,
    mode: b.mode === 'off' || b.mode === 'test' || b.mode === 'live' ? b.mode : c.mode,
    testPhones: Array.isArray(b.testPhones) ? [...new Set(b.testPhones.map(p => toWaId(String(p))).filter(Boolean))].slice(0, 10) : c.testPhones,
    events: Object.fromEntries(EVENTS.map(e => [e, typeof b.events?.[e] === 'boolean' ? b.events[e] : c.events[e]])) as WaConfig['events'],
    includeManual: b.includeManual ?? c.includeManual, autoConfirm: b.autoConfirm ?? c.autoConfirm, ackButtons: b.ackButtons ?? c.ackButtons, notifyInbound: b.notifyInbound ?? c.notifyInbound, askMarketing: b.askMarketing ?? c.askMarketing,
    delaySeconds: int(b.delaySeconds, 0, 1800, c.delaySeconds), dailyCap: int(b.dailyCap, 10, 5000, c.dailyCap),
    quiet: b.quiet ? { enabled: !!b.quiet.enabled, from: int(b.quiet.from, 0, 23, c.quiet.from), to: int(b.quiet.to, 0, 23, c.quiet.to) } : c.quiet,
    rates: b.rates ? { utility: rate(b.rates.utility, c.rates.utility), marketing: rate(b.rates.marketing, c.rates.marketing) } : c.rates };
  if (next.mode !== 'off' && !next.connectedAt) return bad('اربط الرقم أول.');
  if (next.mode === 'test' && !next.testPhones.length) return bad('ضيف رقم واحد على الأقل للتجربة.');
  const saved = await saveConfig(next);
  await logActivity(actor, 'update', 'whatsapp', undefined, `mode ${c.mode} → ${saved.mode} · ${EVENTS.filter(e => saved.events[e]).join(', ')}`);
  return NextResponse.json({ config: publicConfig(saved) });
}
/** Forgets the keys and stops sending. Conversations stay. */
export async function DELETE() {
  const actor = await requireAdminSection('configuration', 'manage');
  if (!actor) return bad('Forbidden', 403);
  const c = await loadConfig();
  const saved = await saveConfig({ ...c, mode: 'off', phoneNumberId: '', wabaId: '', tokenSealed: '', appSecretSealed: '', connectedAt: '', displayPhone: '', verifiedName: '' });
  await setHealth(null);
  await logActivity(actor, 'disconnect', 'whatsapp');
  return NextResponse.json({ config: publicConfig(saved) });
}
