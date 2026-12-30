import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * WhatsApp Cloud API: every rule that does not need the database or the network.
 * Tested on its own by scripts/whatsapp-test.cjs.
 */

// ---------- phones ----------
/** Any written form of an Iraqi mobile (or another country's number) → digits with the country code, as WhatsApp uses it. */
export function toWaId(raw: string | null | undefined) {
  let d = String(raw ?? '').replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x06F0)).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (/^07\d{9}$/.test(d)) d = `964${d.slice(1)}`;
  else if (/^7\d{9}$/.test(d)) d = `964${d}`;
  else if (/^96407\d{9}$/.test(d)) d = `964${d.slice(4)}`;
  return /^[1-9]\d{8,14}$/.test(d) ? d : '';
}
/** 9647701234567 → 07701234567 (how orders store it); other countries keep their code. */
export const localPhone = (waId: string) => /^9647\d{9}$/.test(waId) ? `0${waId.slice(3)}` : waId ? `+${waId}` : '';

const dayWord = (n: number) => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`;
/** 1–2 → "يوم إلى يومين", 2–4 → "يومين إلى 4 أيام". */
export const daysText = (min: number, max: number) => min >= max || min < 1 ? dayWord(Math.max(1, max)) : `${dayWord(min)} إلى ${dayWord(max)}`;

// ---------- events and their texts ----------
export const EVENTS = ['order_received', 'order_confirmed', 'order_shipped', 'order_delivered', 'order_cancelled', 'order_paid', 'back_in_stock', 'follow_up'] as const;
export type WaEvent = typeof EVENTS[number];
export const isEvent = (v: unknown): v is WaEvent => typeof v === 'string' && (EVENTS as readonly string[]).includes(v);
export type Category = 'UTILITY' | 'MARKETING';
export type Button = { type: 'reply'; id: string; text: string } | { type: 'url'; text: string };
export type EventDef = { ar: string; en: string; whenAr: string; whenEn: string; category: Category; body: string; vars: string[]; buttons: Button[]; auto: boolean; defaultOn: boolean };

/** Words staff write in a text, and the sample Meta's reviewers see for each. */
export const VARIABLES: Record<string, string> = {
  الاسم: 'أحمد', رقم_الطلب: 'UR-4F2A9C', القطع: 'محفظة كرافت (بني) ×1', المبلغ: '35,000 د.ع عند الاستلام', المحافظة: 'بغداد', مدة_التوصيل: 'يوم إلى يومين', القطعة: 'محفظة كرافت، اللون بني',
};
const ORDER_VARS = ['الاسم', 'رقم_الطلب', 'القطع', 'المبلغ', 'المحافظة', 'مدة_التوصيل'];
const TRACK: Button = { type: 'url', text: 'تابع طلبك' };
export const EVENT_DEFS: Record<WaEvent, EventDef> = {
  order_received: { ar: 'استلام الطلب', en: 'Order received', whenAr: 'فوراً، من يوصل طلب جديد', whenEn: 'At once, when a new order arrives', category: 'UTILITY', auto: true, defaultOn: true, vars: ORDER_VARS,
    buttons: [{ type: 'reply', id: 'confirm', text: 'أكّد الطلب' }, { type: 'reply', id: 'change', text: 'أريد تعديل' }],
    body: 'مرحباً {الاسم}، وصل طلبك من أور للجلود.\n\nرقم الطلب: {رقم_الطلب}\nالقطع: {القطع}\nالمبلغ: {المبلغ}\nالتوصيل إلى: {المحافظة}\n\nأكّد الطلب حتى نجهزه ونشحنه.' },
  order_confirmed: { ar: 'تأكيد الطلب', en: 'Order confirmed', whenAr: 'من تتحول الحالة إلى «مؤكد»', whenEn: 'When the status becomes Confirmed', category: 'UTILITY', auto: true, defaultOn: true, vars: ORDER_VARS, buttons: [TRACK],
    body: 'مرحباً {الاسم}، تأكد طلبك رقم {رقم_الطلب} وبدينا نجهزه.\n\nالقطع: {القطع}\nالمبلغ: {المبلغ}\n\nنبلغك هنا أول ما ينشحن.' },
  order_shipped: { ar: 'شحن الطلب', en: 'Order shipped', whenAr: 'من تتحول الحالة إلى «تم الشحن»', whenEn: 'When the status becomes Shipped', category: 'UTILITY', auto: true, defaultOn: true, vars: ORDER_VARS, buttons: [TRACK],
    body: 'مرحباً {الاسم}، طلبك رقم {رقم_الطلب} صار بالطريق إلى {المحافظة}.\n\nالمبلغ: {المبلغ}\nالوصول المتوقع خلال: {مدة_التوصيل}\n\nخلي موبايلك قريب، المندوب راح يتصل بيك.' },
  order_delivered: { ar: 'تسليم الطلب', en: 'Order delivered', whenAr: 'من تتحول الحالة إلى «تم التوصيل»', whenEn: 'When the status becomes Delivered', category: 'UTILITY', auto: true, defaultOn: false, vars: ORDER_VARS, buttons: [],
    body: 'مرحباً {الاسم}، تم تسليم طلبك رقم {رقم_الطلب}.\n\nقطعك عليها ضمان 3 سنوات من أور للجلود. إذا عندك أي ملاحظة، رد على هذه الرسالة.' },
  order_cancelled: { ar: 'إلغاء الطلب', en: 'Order cancelled', whenAr: 'من تتحول الحالة إلى «ملغي»', whenEn: 'When the status becomes Cancelled', category: 'UTILITY', auto: true, defaultOn: true, vars: ORDER_VARS, buttons: [],
    body: 'مرحباً {الاسم}، تم إلغاء طلبك رقم {رقم_الطلب}.\n\nإذا الإلغاء صار بالغلط، رد على هذه الرسالة ونرجعه.' },
  order_paid: { ar: 'وصول الدفع الإلكتروني', en: 'Online payment received', whenAr: 'من يكتمل الدفع الإلكتروني', whenEn: 'When an online payment completes', category: 'UTILITY', auto: true, defaultOn: true, vars: ORDER_VARS, buttons: [TRACK],
    body: 'مرحباً {الاسم}، وصل دفعك للطلب رقم {رقم_الطلب}.\n\nالقطع: {القطع}\nالمبلغ: {المبلغ}\n\nنجهز طلبك ونبلغك هنا أول ما ينشحن.' },
  back_in_stock: { ar: 'توفر قطعة نافدة', en: 'Back in stock', whenAr: 'بزر من صفحة «خبرني من يتوفر»', whenEn: 'By button on the back-in-stock page', category: 'MARKETING', auto: false, defaultOn: true, vars: ['الاسم', 'القطعة'], buttons: [{ type: 'url', text: 'اطلبها هسه' }],
    body: 'مرحباً {الاسم}، القطعة اللي طلبت نخبرك عنها توفرت: {القطعة}.\n\nتكدر تطلبها من الزر تحت.' },
  follow_up: { ar: 'متابعة بخصوص الطلب', en: 'Follow-up about an order', whenAr: 'بزر من المحادثة، بعد ما تمر 24 ساعة على رد الزبون', whenEn: 'By button in a chat, once 24 hours have passed', category: 'UTILITY', auto: false, defaultOn: true, vars: ['الاسم', 'رقم_الطلب'], buttons: [],
    body: 'مرحباً {الاسم}، وياك أور للجلود بخصوص طلبك رقم {رقم_الطلب}. نحتاج نأكد وياك معلومة قبل ما نكمل، رد على هذه الرسالة وفريقنا يتابع وياك.' },
};
export const FOOTER = 'أور للجلود · لإيقاف الرسائل اكتب: ايقاف';
/** The event a new order status announces. */
export const STATUS_EVENT: Record<string, WaEvent | undefined> = { confirmed: 'order_confirmed', processing: 'order_confirmed', shipped: 'order_shipped', delivered: 'order_delivered', cancelled: 'order_cancelled' };
/** An event is only sent while the order is still in one of these statuses, so a corrected mistake never reaches the customer. */
export const EVENT_STATUSES: Partial<Record<WaEvent, string[]>> = {
  order_received: ['pending'], order_confirmed: ['confirmed', 'processing'], order_shipped: ['shipped'], order_delivered: ['delivered'], order_cancelled: ['cancelled'], order_paid: ['pending', 'confirmed', 'processing', 'shipped'],
};

const TOKEN = /\{([^{}\s]+)\}/g;
export const tokensOf = (body: string) => [...body.matchAll(TOKEN)].map(m => m[1]);
/** Meta refuses line breaks, tabs and long runs of spaces inside a value. */
export const cleanValue = (v: string, max = 300) => { const s = String(v ?? '').replace(/\s+/g, ' ').trim(); return (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s) || '—'; };
export const renderBody = (body: string, values: Record<string, string>) => body.replace(TOKEN, (_m, k) => cleanValue(values[k] ?? ''));
/** Problems Meta would reject, told before sending the text for review. */
export function bodyProblem(event: WaEvent, body: string) {
  const text = body.trim(), tokens = tokensOf(text), allowed = EVENT_DEFS[event].vars;
  if (text.length < 20) return 'النص قصير.';
  if (text.length > 900) return 'النص أطول من 900 حرف.';
  const unknown = tokens.find(t => !allowed.includes(t));
  if (unknown) return `الكلمة {${unknown}} ما تنفع بهذه الرسالة. المتوفر: ${allowed.map(a => `{${a}}`).join(' ')}`;
  if (new Set(tokens).size !== tokens.length) return 'كل كلمة بين قوسين تنكتب مرة وحدة بس.';
  if (/^\{/.test(text) || /\}[.،!؟\s]*$/.test(text)) return 'ميتا ما تقبل الرسالة تبدي أو تنتهي بكلمة متغيرة. ضيف كلام قبلها أو بعدها.';
  if (/\}\s*\{/.test(text)) return 'خلي كلام بين كل كلمتين متغيرات.';
  if (/\n{3,}/.test(text)) return 'ماكو داعي لأكثر من سطر فارغ واحد.';
  if (/[{}]/.test(text.replace(TOKEN, ''))) return 'أكو قوس { } ناقص أو زايد.';
  return null;
}
/** Our text → the components Meta stores: {الاسم} becomes {{1}}, and so on. */
export function templateComponents(event: WaEvent, body: string, base: string) {
  const def = EVENT_DEFS[event], order = tokensOf(body);
  let i = 0;
  const components: Record<string, unknown>[] = [{ type: 'BODY', text: body.trim().replace(TOKEN, () => `{{${++i}}}`), ...(order.length ? { example: { body_text: [order.map(t => VARIABLES[t] ?? '—')] } } : {}) }, { type: 'FOOTER', text: FOOTER }];
  if (def.buttons.length) components.push({ type: 'BUTTONS', buttons: def.buttons.map(b => b.type === 'reply' ? { type: 'QUICK_REPLY', text: b.text } : { type: 'URL', text: b.text, url: `${base}/t/{{1}}`, example: [`${base}/t/UR-4F2A9C`] }) });
  return components;
}
export type Outgoing = { event: WaEvent; body: string; values: Record<string, string>; link?: string; orderId?: number | null };
/** The `template` message for an approved text. */
export function templateMessage(name: string, m: Outgoing) {
  const def = EVENT_DEFS[m.event], tokens = tokensOf(m.body), components: Record<string, unknown>[] = [];
  if (tokens.length) components.push({ type: 'body', parameters: tokens.map(t => ({ type: 'text', text: cleanValue(m.values[t] ?? '') })) });
  def.buttons.forEach((b, index) => components.push(b.type === 'reply'
    ? { type: 'button', sub_type: 'quick_reply', index: String(index), parameters: [{ type: 'payload', payload: `ur:${b.id}:${m.orderId ?? 0}` }] }
    : { type: 'button', sub_type: 'url', index: String(index), parameters: [{ type: 'text', text: m.link ?? '' }] }));
  return { type: 'template', template: { name, language: { code: 'ar' }, ...(components.length ? { components } : {}) } };
}
/** The same message as a normal reply: allowed (and cheaper) while the customer wrote in the last 24 hours. */
export function sessionMessage(m: Outgoing, base: string) {
  const def = EVENT_DEFS[m.event], text = renderBody(m.body, m.values);
  const replies = def.buttons.filter(b => b.type === 'reply'), url = def.buttons.find(b => b.type === 'url');
  if (replies.length) return { type: 'interactive', interactive: { type: 'button', body: { text }, action: { buttons: replies.map(b => ({ type: 'reply', reply: { id: `ur:${(b as { id: string }).id}:${m.orderId ?? 0}`, title: b.text } })) } } };
  if (url && m.link) return { type: 'interactive', interactive: { type: 'cta_url', body: { text }, action: { name: 'cta_url', parameters: { display_text: url.text, url: `${base}/t/${m.link}` } } } };
  return { type: 'text', text: { body: text, preview_url: false } };
}

// ---------- time ----------
/** Replies are free-form for 24 hours after the customer's last message; five minutes are kept as a margin. */
export const WINDOW_MS = 24 * 3600e3;
export const windowOpen = (lastInboundAt: Date | null | undefined, now = new Date()) => !!lastInboundAt && now.getTime() - lastInboundAt.getTime() < WINDOW_MS - 5 * 60e3;
export type Quiet = { enabled: boolean; from: number; to: number };
const BAGHDAD = 3 * 3600e3;
/** Moves a time that falls in the quiet hours (Baghdad) to the hour they end. */
export function afterQuiet(at: Date, quiet: Quiet) {
  if (!quiet.enabled || quiet.from === quiet.to) return at;
  const local = new Date(at.getTime() + BAGHDAD), h = local.getUTCHours();
  const inside = quiet.from < quiet.to ? h >= quiet.from && h < quiet.to : h >= quiet.from || h < quiet.to;
  if (!inside) return at;
  const end = new Date(local); end.setUTCHours(quiet.to, 0, 0, 0);
  if (end <= local) end.setUTCDate(end.getUTCDate() + 1);
  return new Date(end.getTime() - BAGHDAD);
}
export const MAX_ATTEMPTS = 5;
/** 1, 5, 20 and 60 minutes. */
export const retryDelay = (attempts: number) => [1, 5, 20, 60][Math.min(Math.max(attempts, 1), 4) - 1] * 60e3;

// ---------- delivery states ----------
export type MsgStatus = 'queued' | 'sending' | 'accepted' | 'sent' | 'delivered' | 'read' | 'failed' | 'skipped' | 'received';
const RANK: Record<string, number> = { queued: 0, sending: 1, accepted: 2, sent: 3, failed: 3.5, delivered: 4, read: 5 };
/** Meta's updates can arrive late or out of order; a message only ever moves forward. */
export const movesForward = (from: string, to: string) => (RANK[to] ?? -1) > (RANK[from] ?? 99);

// ---------- errors ----------
export type ErrorKind = 'retry' | 'permanent' | 'account';
const RETRY = new Set([1, 2, 4, 80007, 130429, 131000, 131016, 131056, 131057, 133004]);
const ACCOUNT = new Set([0, 3, 10, 190, 200, 368, 131005, 131031, 131042, 131048, 133010]);
export function errorKind(code: number | null | undefined, httpStatus = 400): ErrorKind {
  if (code != null && ACCOUNT.has(code)) return 'account';
  if (code != null && code >= 200 && code <= 299) return 'account';
  if (code != null && RETRY.has(code)) return 'retry';
  if (code == null || code === undefined) return httpStatus >= 500 || httpStatus === 429 ? 'retry' : 'permanent';
  return httpStatus >= 500 ? 'retry' : 'permanent';
}
const ERROR_AR: Record<number, string> = {
  100: 'Meta رفضت البيانات المرسلة', 190: 'مفتاح الربط (Access token) منتهي أو غلط. حدّثه من الإعدادات', 368: 'Meta أوقفت الحساب مؤقتاً بسبب مخالفة', 80007: 'وصلنا حد الإرسال، يعيد لوحده', 130429: 'وصلنا حد الإرسال، يعيد لوحده', 130472: 'Meta ما وصّلتها لأن رقم الزبون ضمن تجربة عندها',
  131000: 'خلل مؤقت عند Meta، يعيد لوحده', 131005: 'المفتاح ما عنده صلاحية الإرسال', 131016: 'خدمة واتساب متوقفة مؤقتاً، يعيد لوحده', 131021: 'رقم الزبون هو نفسه رقم المتجر', 131026: 'الرقم ما عليه واتساب، أو تطبيقه قديم', 131031: 'Meta قفلت حساب واتساب', 131042: 'أكو مشكلة بطريقة الدفع بحساب Meta',
  131047: 'مرت 24 ساعة على آخر رسالة من الزبون', 131048: 'Meta حددت الإرسال بسبب بلاغات أو حظر من زباين', 131049: 'Meta ما وصّلتها حتى ما تكثر الرسائل الدعائية على الزبون', 131050: 'الزبون أوقف الرسائل الدعائية', 131051: 'نوع الرسالة غير مدعوم', 131056: 'رسائل كثيرة لنفس الزبون بوقت قصير، يعيد لوحده', 131062: 'هذا الزبون يحتاج رقم هاتف',
  132000: 'عدد المتغيرات ما يطابق القالب', 132001: 'القالب مو موجود أو بعده ما انقبل', 132005: 'النص أطول من المسموح', 132007: 'القالب يخالف سياسة Meta', 132012: 'صيغة متغيرات القالب غلط', 132015: 'Meta أوقفت القالب مؤقتاً لضعف جودته', 132016: 'Meta عطلت القالب نهائياً', 133010: 'رقم المتجر غير مسجل بـ Cloud API',
};
export const errorText = (code: number | null | undefined, fallback = '') => (code != null && ERROR_AR[code]) || fallback || 'خطأ غير معروف';

// ---------- opt-out ----------
const plainWord = (t: string) => t.trim().toLowerCase().replace(/[إأآ]/g, 'ا').replace(/[ًٌٍَُِّْـ.!،]/g, '').replace(/\s+/g, ' ').trim();
export function optWord(text: string): 'out' | 'in' | null {
  const t = plainWord(text);
  if (['ايقاف', 'اوقف', 'وقف', 'ايقاف الرسائل', 'اوقف الرسائل', 'stop', 'unsubscribe'].includes(t)) return 'out';
  if (['تفعيل', 'تفعيل الرسائل', 'start'].includes(t)) return 'in';
  return null;
}

// ---------- signatures and secrets ----------
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
/** Only Meta knows the app secret, so only Meta can sign a webhook. */
export function validSignature(raw: string, header: string | null, appSecret: string) {
  if (!appSecret || !header?.startsWith('sha256=')) return false;
  return same(createHmac('sha256', appSecret).update(raw, 'utf8').digest('hex'), header.slice(7));
}
export const appSecretProof = (token: string, appSecret: string) => createHmac('sha256', appSecret).update(token).digest('hex');
export const safeEqual = same;
const keyOf = (secret: string) => createHash('sha256').update(`ur-whatsapp:${secret}`).digest();
/** Keys are stored encrypted (AES-256-GCM), so a database backup file does not reveal them. */
export function seal(plain: string, secret: string) {
  if (!plain) return '';
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keyOf(secret), iv);
  const data = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url')}`;
}
export function unseal(sealed: string, secret: string) {
  if (!sealed?.startsWith('v1.')) return '';
  try {
    const b = Buffer.from(sealed.slice(3), 'base64url'), d = createDecipheriv('aes-256-gcm', keyOf(secret), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return ''; }
}

// ---------- reading a webhook ----------
type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === 'object' && !Array.isArray(v) ? v as J : {});
const arr = (v: unknown): J[] => (Array.isArray(v) ? v.map(obj) : []);
const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
export type Media = { id: string; mime: string; name?: string; voice?: boolean };
export type Inbound = { wamid: string; from: string; bsuid: string; name: string; username: string; at: Date; type: string; body: string; media: Media | null; payload: string; replyTo: string; echo: boolean };
export type StatusUpdate = { wamid: string; ours: number | null; status: 'sent' | 'delivered' | 'read' | 'failed'; at: Date; bsuid: string; billable: boolean | null; category: string; code: number | null; error: string };
export type TemplateUpdate = { name: string; status?: string; category?: string; reason?: string };
export type WebhookEvents = { messages: Inbound[]; statuses: StatusUpdate[]; templates: TemplateUpdate[] };
const MEDIA_TYPES = ['image', 'video', 'audio', 'document', 'sticker'];
const TYPE_AR: Record<string, string> = { image: 'صورة', video: 'فيديو', audio: 'رسالة صوتية', document: 'ملف', sticker: 'ملصق', location: 'موقع على الخريطة', contacts: 'جهة اتصال' };
export const typeLabel = (type: string) => TYPE_AR[type] ?? 'رسالة';
const when = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? new Date(n * 1000) : new Date(); };

function readMessage(m: J, contact: J, echo: boolean): Inbound | null {
  const wamid = str(m.id); if (!wamid) return null;
  const type = str(m.type) || 'unsupported', part = obj(m[type]);
  let body = '', payload = '', media: Media | null = null, kind = type;
  if (type === 'text') body = str(part.body);
  else if (type === 'button') { body = str(part.text); payload = str(part.payload); kind = 'text'; }
  else if (type === 'interactive') { const r = obj(part.button_reply ?? part.list_reply); body = str(r.title); payload = str(r.id); kind = 'text'; }
  else if (MEDIA_TYPES.includes(type)) { media = { id: str(part.id), mime: str(part.mime_type).split(';')[0], ...(str(part.filename) ? { name: str(part.filename).slice(0, 120) } : {}), ...(part.voice === true ? { voice: true } : {}) }; body = str(part.caption); }
  else if (type === 'location') body = [str(part.name), str(part.address), `https://maps.google.com/?q=${Number(part.latitude) || 0},${Number(part.longitude) || 0}`].filter(Boolean).join('\n');
  else if (type === 'contacts') body = arr(m.contacts).map(c => [str(obj(c.name).formatted_name), str(arr(c.phones)[0]?.phone)].filter(Boolean).join(' · ')).join('\n');
  else if (type === 'reaction') { body = str(part.emoji); if (!body) return null; }
  else { kind = 'unsupported'; body = ''; }
  const profile = obj(contact.profile);
  // In an echo (the owner answered from the phone app) the customer is the recipient.
  const from = echo ? str(m.to) || str(contact.wa_id) : str(m.from) || str(contact.wa_id);
  return { wamid, from: toWaId(from), bsuid: (echo ? str(m.to_user_id) : str(m.from_user_id)) || str(contact.user_id), name: str(profile.name).slice(0, 100), username: str(profile.username).slice(0, 60), at: when(m.timestamp), type: kind, body: body.slice(0, 4096), media, payload: payload.slice(0, 200), replyTo: str(obj(m.context).id), echo };
}
/** Meta's webhook JSON → the few things the shop cares about. Anything for another number is ignored. */
export function readWebhook(json: unknown, phoneNumberId: string): WebhookEvents {
  const out: WebhookEvents = { messages: [], statuses: [], templates: [] };
  for (const entry of arr(obj(json).entry)) for (const change of arr(entry.changes)) {
    const field = str(change.field), v = obj(change.value);
    if (field === 'message_template_status_update') { const reason = str(v.reason); out.templates.push({ name: str(v.message_template_name), status: str(v.event).toUpperCase(), reason: reason === 'NONE' ? '' : reason }); continue; }
    if (field === 'template_category_update') { out.templates.push({ name: str(v.message_template_name), category: str(v.new_category).toUpperCase() }); continue; }
    if (field !== 'messages' && field !== 'smb_message_echoes') continue;
    if (str(obj(v.metadata).phone_number_id) !== phoneNumberId) continue;
    const contacts = arr(v.contacts);
    const contactFor = (m: J) => contacts.find(c => (str(c.wa_id) && str(c.wa_id) === str(m.from)) || (str(c.user_id) && str(c.user_id) === str(m.from_user_id))) ?? (contacts.length === 1 ? contacts[0] : {});
    for (const m of arr(v.messages)) { const r = readMessage(m, contactFor(m), false); if (r && (r.from || r.bsuid)) out.messages.push(r); }
    for (const m of arr(v.message_echoes)) { const r = readMessage(m, {}, true); if (r && (r.from || r.bsuid)) out.messages.push(r); }
    for (const s of arr(v.statuses)) {
      const status = str(s.status);
      if (!['sent', 'delivered', 'read', 'failed'].includes(status)) continue;
      const pricing = obj(s.pricing), e = arr(s.errors)[0] ?? {}, ours = /^ur-(\d+)$/.exec(str(s.biz_opaque_callback_data));
      out.statuses.push({ wamid: str(s.id), ours: ours ? Number(ours[1]) : null, status: status as StatusUpdate['status'], at: when(s.timestamp), bsuid: str(s.recipient_user_id), billable: typeof pricing.billable === 'boolean' ? pricing.billable : null, category: str(pricing.category).toLowerCase(), code: e.code == null ? null : Number(e.code), error: str(obj(e.error_data).details) || str(e.title) });
    }
  }
  return out;
}
/** "ur:confirm:128" → the button a customer pressed on order 128. */
export function readPayload(payload: string) { const m = /^ur:(confirm|change):(\d{1,9})$/.exec(payload); return m ? { action: m[1] as 'confirm' | 'change', orderId: Number(m[2]) } : null; }
