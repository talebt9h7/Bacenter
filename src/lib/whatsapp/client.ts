import { appSecretProof, errorKind, errorText, type ErrorKind } from './rules';
import { secretsOf, type WaConfig } from './config';

/** Calls to Meta's Graph API. The base is overridable only so automated tests can run without Meta. */
const GRAPH = process.env.WHATSAPP_GRAPH_BASE || 'https://graph.facebook.com/v26.0';
type J = Record<string, unknown>;
export type GraphError = { ok: false; code: number | null; kind: ErrorKind | 'unknown'; error: string; detail: string };
export type GraphResult<T = J> = { ok: true; data: T } | GraphError;

export async function graph<T = J>(config: WaConfig, path: string, init: { method?: string; json?: unknown; form?: FormData; raw?: Buffer; timeout?: number } = {}): Promise<GraphResult<T>> {
  const { token, appSecret } = secretsOf(config);
  if (!token || !appSecret) return { ok: false, code: 190, kind: 'account', error: 'مفاتيح الربط ناقصة. أدخلها من جديد بالإعدادات', detail: '' };
  const url = `${GRAPH}/${path}${path.includes('?') ? '&' : '?'}appsecret_proof=${appSecretProof(token, appSecret)}`;
  const writes = (init.method ?? 'GET') !== 'GET';
  try {
    const r = await fetch(url, { method: init.method ?? 'GET', headers: { Authorization: `${init.raw ? 'OAuth' : 'Bearer'} ${token}`, ...(init.raw ? { file_offset: '0', 'Content-Type': 'application/octet-stream' } : {}), ...(init.json !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: init.raw ? new Uint8Array(init.raw) : init.form ?? (init.json !== undefined ? JSON.stringify(init.json) : undefined), signal: AbortSignal.timeout(init.timeout ?? 15000), cache: 'no-store' });
    const data = await r.json().catch(() => null) as J | null;
    if (r.ok && data) return { ok: true, data: data as T };
    const e = (data?.error ?? {}) as { code?: number; message?: string; error_user_msg?: string; error_data?: { details?: string } };
    const code = typeof e.code === 'number' ? e.code : null, detail = e.error_data?.details || e.error_user_msg || e.message || `HTTP ${r.status}`;
    return { ok: false, code, kind: errorKind(code, r.status), error: errorText(code, detail), detail: String(detail).slice(0, 400) };
  } catch (error) {
    // No answer: a message may or may not have gone out, so a write is "unknown", never blindly repeated.
    return { ok: false, code: null, kind: writes ? 'unknown' : 'retry', error: 'ما وصل رد من Meta', detail: error instanceof Error ? error.message.slice(0, 200) : '' };
  }
}

export type Recipient = { phone: string | null; bsuid: string | null };
/** Sends one message. `id` is our own row: Meta repeats it in every delivery update. */
export async function sendMessage(config: WaConfig, to: Recipient, id: number, message: J, replyTo?: string | null): Promise<{ ok: true; wamid: string } | GraphError> {
  const r = await graph<{ messages?: { id?: string }[] }>(config, `${config.phoneNumberId}/messages`, { method: 'POST', json: { messaging_product: 'whatsapp', recipient_type: 'individual', ...(to.phone ? { to: to.phone } : { recipient: to.bsuid }), biz_opaque_callback_data: `ur-${id}`, ...(replyTo ? { context: { message_id: replyTo } } : {}), ...message } });
  if (!r.ok) return r;
  const wamid = r.data.messages?.[0]?.id;
  return wamid ? { ok: true, wamid } : { ok: false, code: null, kind: 'unknown', error: 'رد Meta ما بيه رقم الرسالة', detail: '' };
}
/** Shows the customer two blue ticks on their last message. */
export const markRead = (config: WaConfig, wamid: string) => graph(config, `${config.phoneNumberId}/messages`, { method: 'POST', json: { messaging_product: 'whatsapp', status: 'read', message_id: wamid }, timeout: 6000 });

export async function uploadMedia(config: WaConfig, file: { data: Buffer; mime: string; name: string }) {
  const form = new FormData(), type = file.mime === 'audio/ogg' ? 'audio/ogg; codecs=opus' : file.mime; // plain "audio/ogg" is refused
  form.append('messaging_product', 'whatsapp'); form.append('type', type);
  form.append('file', new Blob([new Uint8Array(file.data)], { type }), file.name);
  return graph<{ id: string }>(config, `${config.phoneNumberId}/media`, { method: 'POST', form, timeout: 45000 });
}
export const uploadImage = (config: WaConfig, data: Buffer) => uploadMedia(config, { data, mime: 'image/jpeg', name: 'photo.jpg' });
/** The sample photo Meta's reviewers see with a campaign text (Resumable Upload API). */
export async function uploadHeaderSample(config: WaConfig, file: Buffer): Promise<GraphResult<{ h: string }>> {
  const app = await graph<{ id: string }>(config, 'app?fields=id');
  if (!app.ok) return app;
  const session = await graph<{ id: string }>(config, `${app.data.id}/uploads?file_name=photo.jpg&file_length=${file.length}&file_type=image%2Fjpeg`, { method: 'POST' });
  if (!session.ok) return session;
  return graph<{ h: string }>(config, session.data.id, { method: 'POST', raw: file, timeout: 30000 });
}
const MEDIA_HOSTS = /(^|\.)(fbsbx\.com|fbcdn\.net|facebook\.com|whatsapp\.net)$/;
/** A photo or voice note a customer sent. The link Meta gives only opens with our key, so the server fetches it. */
export async function fetchMedia(config: WaConfig, mediaId: string, range?: string | null) {
  const meta = await graph<{ url?: string; mime_type?: string; file_size?: number }>(config, encodeURIComponent(mediaId));
  if (!meta.ok || !meta.data.url) return null;
  const url = new URL(meta.data.url);
  const test = process.env.WHATSAPP_GRAPH_BASE && url.origin === new URL(process.env.WHATSAPP_GRAPH_BASE).origin;
  if (!test && (url.protocol !== 'https:' || !MEDIA_HOSTS.test(url.hostname))) return null;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${secretsOf(config).token}`, ...(range ? { Range: range } : {}) }, signal: AbortSignal.timeout(30000), cache: 'no-store' });
  return r.ok && r.body ? { body: r.body, mime: (meta.data.mime_type ?? r.headers.get('content-type') ?? '').split(';')[0].trim(), partial: r.status === 206 ? r.headers.get('content-range') : null, length: r.headers.get('content-length') } : null;
}
