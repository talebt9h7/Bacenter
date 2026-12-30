'use client';
import Link from '@/components/link';
import { useState, type ReactNode } from 'react';
import { ArrowRight, BadgeCheck, Check, ChevronDown, Copy, ExternalLink, KeyRound, LoaderCircle, MessageCircle, Power, RefreshCw, Save, Send, SlidersHorizontal, Unplug } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { Health, Mode } from '@/lib/whatsapp/config';
import type { PublicWaConfig, TemplateRow } from '@/lib/whatsapp/data';
import type { EventDef, WaEvent } from '@/lib/whatsapp/rules';
import { api, useFlash } from './ui';
import { Card, PageHero } from './dash-ui';
import './whatsapp.css';

type Templates = Partial<Record<WaEvent, TemplateRow[]>>;
type Props = { initial: PublicWaConfig; initialTemplates: Templates; defs: Record<WaEvent, EventDef>; samples: Record<string, string>; footer: string; health: Health; webhook: string; canManage: boolean };
const REVIEW: Record<string, { ar: string; en: string; tone: string }> = { APPROVED: { ar: 'موافق عليه', en: 'Approved', tone: 'ok' }, PENDING: { ar: 'قيد المراجعة', en: 'In review', tone: 'wait' }, IN_APPEAL: { ar: 'قيد المراجعة', en: 'In review', tone: 'wait' }, REJECTED: { ar: 'مرفوض', en: 'Rejected', tone: 'bad' }, PAUSED: { ar: 'موقوف مؤقتاً', en: 'Paused', tone: 'bad' }, DISABLED: { ar: 'معطل', en: 'Disabled', tone: 'bad' } };

/** Admin → WhatsApp → Settings: connecting the number, the automatic messages and their rules. */
export function WhatsAppSetup({ initial, initialTemplates, defs, samples, footer, health, webhook, canManage }: Props) {
  const { language } = useLanguage(), ar = language === 'ar';
  const tt = (en: string, a: string) => (ar ? a : en);
  const { flash, success, fail } = useFlash();
  const [c, setC] = useState(initial), [saved, setSaved] = useState(initial), [templates, setTemplates] = useState(initialTemplates);
  const [busy, setBusy] = useState<string | null>(null), [phones, setPhones] = useState(initial.testPhones.map(p => `0${p.slice(3)}`).join('\n'));
  const events = Object.keys(defs) as WaEvent[];
  const set = (patch: Partial<PublicWaConfig>) => setC(x => ({ ...x, ...patch }));
  const dirty = JSON.stringify(c) !== JSON.stringify(saved) || phones !== saved.testPhones.map(p => `0${p.slice(3)}`).join('\n');
  const approved = (e: WaEvent) => templates[e]?.some(t => t.status === 'APPROVED');
  const run = async (key: string, job: () => Promise<void>) => { setBusy(key); try { await job(); } catch (e) { fail(e); } finally { setBusy(null); } };
  const take = (config: PublicWaConfig) => { setC(config); setSaved(config); setPhones(config.testPhones.map(p => `0${p.slice(3)}`).join('\n')); };
  const save = (patch: Partial<PublicWaConfig> = {}, note = tt('Saved.', 'انحفظت الإعدادات.')) => run('save', async () => { const r = await api<{ config: PublicWaConfig }>('/api/admin/whatsapp/settings', { method: 'PUT', json: { ...c, ...patch, testPhones: phones.split(/[\s,،]+/).filter(Boolean) } }); take(r.config); success(note); });
  const sync = () => run('sync', async () => { const r = await api<{ templates: Templates }>('/api/admin/whatsapp/templates?sync=1'); setTemplates(r.templates); success(tt('Up to date.', 'تحدثت الحالة من Meta.')); });
  const submitAll = () => run('all', async () => { const r = await api<{ sent: number; templates: Templates; error?: string }>('/api/admin/whatsapp/templates', { method: 'POST', json: { all: true } }); setTemplates(r.templates); if (r.error) fail(new Error(r.error)); else success(tt(`${r.sent} texts sent for review.`, `انرسل ${r.sent} نصوص للمراجعة.`)); });
  const missing = events.filter(e => !templates[e]?.length).length, on = events.filter(e => defs[e].auto && c.events[e]), ready = on.filter(approved).length;
  const modes: [Mode, string][] = [['off', tt('Off', 'متوقف')], ['test', tt('Test', 'تجربة')], ['live', tt('Live', 'شغّال للزباين')]];
  function changeMode(mode: Mode) {
    if (mode === c.mode) return;
    if (mode === 'live' && !window.confirm(tt('Customers start receiving messages from now on. Turn it on?', `من هسه الزباين تبدي توصلهم رسائل عن طلباتهم.${ready < on.length ? `\nانتبه: ${on.length - ready} من الرسائل المفعلة نصها بعده ما موافق عليه، وما تنرسل لحد ما توافق Meta.` : ''}\nأشغّله؟`))) return;
    void save({ mode }, mode === 'live' ? tt('WhatsApp is live.', 'واتساب اشتغل للزباين.') : mode === 'test' ? tt('Test mode is on.', 'وضع التجربة شغال.') : tt('Sending is off.', 'توقف الإرسال.'));
  }

  return <main className="admin-page dash wa-page">
    <PageHero eyebrow={<Link href="/admin/whatsapp" className="wa-crumb"><ArrowRight size={14} /> {tt('WhatsApp', 'واتساب')}</Link>} title={tt('WhatsApp settings', 'إعدادات واتساب')} description={tt('Connect the shop’s number, then choose what customers are told about their orders.', 'اربط رقم المتجر، وبعدها اختار شنو يوصل للزبون عن طلبه.')}
      actions={canManage && dirty ? <div className="dash-quick"><button type="button" className="dash-btn primary" disabled={busy !== null} onClick={() => void save()}>{busy === 'save' ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} {tt('Save changes', 'حفظ التغييرات')}</button></div> : null} />
    {flash}
    {health && <div className="wa-notice tone-bad" role="status"><Power size={17} /><p><b>{tt('On hold:', 'الإرسال التلقائي واقف:')}</b> {health.message}</p></div>}

    <Card title={tt('Sending', 'حالة الإرسال')} icon={<Power size={16} />}>
      <div className="wa-mode">
        <div className="admin-segmented" role="group" aria-label={tt('Sending', 'حالة الإرسال')}>{modes.map(([m, label]) => <button key={m} type="button" className={c.mode === m ? 'active' : ''} aria-pressed={c.mode === m} disabled={!canManage || busy !== null || (!c.connected && m !== 'off')} onClick={() => changeMode(m)}>{label}</button>)}</div>
        <p>{!c.connected ? tt('Connect the number first.', 'اربط الرقم أول، وبعدها يشتغل الإرسال.') : c.mode === 'off' ? tt('Nothing is sent. Chats still arrive.', 'ما تنرسل أي رسالة. رسائل الزباين تبقى توصل.') : c.mode === 'test' ? tt('Only the numbers below receive messages. Customers get nothing.', 'الرسائل توصل للأرقام تحت بس. الزباين ما يوصلهم شي.') : tt('Customers receive the messages switched on below.', 'الزباين توصلهم الرسائل المفعلة تحت.')}</p>
      </div>
      {c.mode !== 'live' && <label className="admin-field wa-phones"><span>{tt('Test numbers, one per line', 'أرقام التجربة، كل رقم بسطر')}</span><textarea dir="ltr" rows={2} value={phones} disabled={!canManage} placeholder="07701234567" onChange={e => setPhones(e.target.value)} /></label>}
    </Card>

    <Connection c={c} webhook={webhook} canManage={canManage} busy={busy} run={run} onConfig={(config, note) => { take(config); success(note); }} ar={ar} />

    <Card title={tt('Messages', 'الرسائل')} icon={<MessageCircle size={16} />} action={c.connected && canManage ? <div className="wa-actions">{missing > 0 && <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" disabled={busy !== null} onClick={() => void submitAll()}>{busy === 'all' ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />} {tt(`Send ${missing} texts for review`, `ابعث النصوص للمراجعة (${missing})`)}</button>}<button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => void sync()}><RefreshCw size={14} className={busy === 'sync' ? 'spin' : ''} /> {tt('Check review', 'حدّث الحالة')}</button></div> : null}>
      <p className="wa-lead">{tt('Meta reviews every text once before it can be sent. If you change a text, the old one stays in use until the new one is approved.', 'Meta تراجع كل نص مرة وحدة قبل ما ينرسل. إذا غيرت نص، يبقى القديم شغال لحد ما ينقبل الجديد.')}</p>
      <div className="wa-events">{events.map(e => <EventRow key={e} event={e} def={defs[e]} versions={templates[e] ?? []} on={c.events[e]} connected={c.connected} canManage={canManage} samples={samples} footer={footer} ar={ar} busy={busy} onToggle={v => set({ events: { ...c.events, [e]: v } })} onSubmit={body => run(`t-${e}`, async () => { const r = await api<{ templates: Templates }>('/api/admin/whatsapp/templates', { method: 'POST', json: { event: e, body } }); setTemplates(r.templates); success(tt('Sent for review.', 'انرسل النص للمراجعة.')); })} />)}</div>
    </Card>

    <Card title={tt('Rules', 'قواعد الإرسال')} icon={<SlidersHorizontal size={16} />}>
      <div className="wa-rules">
        <Rule title={tt('Time to correct a mistake', 'مهلة لتصحيح الغلط')} text={tt('Status messages wait this long. If the status is changed back meanwhile, nothing is sent.', 'رسالة تغيير الحالة تنتظر هالمدة. إذا رجّعت الحالة خلالها، ما ينرسل شي.')}><select value={c.delaySeconds} disabled={!canManage} aria-label={tt('Delay', 'المهلة')} onChange={e => set({ delaySeconds: Number(e.target.value) })}>{[[0, tt('None', 'بدون')], [60, tt('1 minute', 'دقيقة')], [180, tt('3 minutes', '3 دقايق')], [600, tt('10 minutes', '10 دقايق')], [1800, tt('30 minutes', 'نص ساعة')]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Rule>
        <Rule title={tt('Quiet hours', 'ساعات الهدوء')} text={tt('Status messages wait until morning. Order received and payment messages go at once.', 'رسائل الحالة تنتظر للصبح. رسالة استلام الطلب والدفع تنرسل فوراً بأي وقت.')}><span className="wa-hours"><Toggle on={c.quiet.enabled} disabled={!canManage} label={tt('Quiet hours', 'ساعات الهدوء')} onChange={v => set({ quiet: { ...c.quiet, enabled: v } })} />{c.quiet.enabled && <>{tt('from', 'من')} <Hour v={c.quiet.from} ar={ar} label={tt('From', 'من')} disabled={!canManage} onChange={from => set({ quiet: { ...c.quiet, from } })} /> {tt('to', 'إلى')} <Hour v={c.quiet.to} ar={ar} label={tt('To', 'إلى')} disabled={!canManage} onChange={to => set({ quiet: { ...c.quiet, to } })} /></>}</span></Rule>
        <Rule title={tt('Orders entered by hand', 'الطلبات اليدوية')} text={tt('Orders from Facebook, Instagram and WhatsApp get the same messages. Wholesale never does.', 'طلبات فيسبوك وإنستغرام وواتساب اللي تدخلها أنت توصلها نفس الرسائل. الجملة ما توصلها أبداً.')}><Toggle on={c.includeManual} disabled={!canManage} label={tt('Orders entered by hand', 'الطلبات اليدوية')} onChange={v => set({ includeManual: v })} /></Rule>
        <Rule title={tt('Confirm the order when the customer presses the button', 'الطلب يتأكد لوحده من يضغط الزبون الزر')} text={tt('Takes the pieces out of stock at once. When off, you see the customer’s answer and confirm yourself.', 'تنسحب القطع من المخزون فوراً. إذا مطفي، يطلعلك جواب الزبون وأنت تأكد بنفسك.')}><Toggle on={c.autoConfirm} disabled={!canManage} label={tt('Automatic confirmation', 'التأكيد التلقائي')} onChange={v => set({ autoConfirm: v })} /></Rule>
        <Rule title={tt('Answer button presses', 'رد على ضغطة الزر')} text={tt('A short thank-you when they confirm, or “tell us what to change”.', 'شكر قصير من يأكد، أو «اكتبلنا شنو تعدل» من يطلب تعديل.')}><Toggle on={c.ackButtons} disabled={!canManage} label={tt('Answer button presses', 'رد على ضغطة الزر')} onChange={v => set({ ackButtons: v })} /></Rule>
        <Rule title={tt('Ask customers if they want offers', 'اسأل الزبون إذا يريد عروض')} text={tt('Asked once, after they confirm an order, plus an unticked box at checkout. Campaigns go only to people who agree.', 'مرة وحدة بعد ما يأكد طلبه، ومربع غير مؤشر بصفحة إكمال الطلب. الحملات توصل للي وافق بس.')}><Toggle on={c.askMarketing} disabled={!canManage} label={tt('Ask about offers', 'السؤال عن العروض')} onChange={v => set({ askMarketing: v })} /></Rule>
        <Rule title={tt('Tell me on Telegram about new customer messages', 'بلغني بتيليكرام من يراسل زبون')} text={tt('One alert per chat until someone reads it. Uses the Telegram you already connected.', 'تنبيه واحد لكل محادثة لحد ما تنقرا. يستخدم تيليكرام المربوط عندك.')}><Toggle on={c.notifyInbound} disabled={!canManage} label={tt('Telegram alert', 'تنبيه تيليكرام')} onChange={v => set({ notifyInbound: v })} /></Rule>
        <Rule title={tt('Daily safety limit', 'حد أمان يومي')} text={tt('Automatic messages stop at this number, in case something goes wrong.', 'الرسائل التلقائية توقف عند هذا العدد باليوم، حتى أي خلل ما يكلفك.')}><input type="number" min={10} max={5000} value={c.dailyCap} disabled={!canManage} aria-label={tt('Daily limit', 'الحد اليومي')} onChange={e => set({ dailyCap: Number(e.target.value) })} /></Rule>
      </div>
      {canManage && dirty && <div className="wa-save"><button type="button" className="admin-btn admin-btn-primary" disabled={busy !== null} onClick={() => void save()}>{busy === 'save' ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />} {tt('Save changes', 'حفظ التغييرات')}</button></div>}
    </Card>
  </main>;
}
function Rule({ title, text, children }: { title: string; text: string; children: ReactNode }) { return <div className="wa-rule"><div><b>{title}</b><p>{text}</p></div><div className="wa-rule-end">{children}</div></div>; }
function Toggle({ on, onChange, disabled, label }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string }) { return <label className="int-switch"><input type="checkbox" checked={on} disabled={disabled} aria-label={label} onChange={e => onChange(e.target.checked)} /><span /></label>; }
function Hour({ v, onChange, ar, disabled, label }: { v: number; onChange: (v: number) => void; ar: boolean; disabled: boolean; label: string }) { return <select value={v} disabled={disabled} aria-label={label} onChange={e => onChange(Number(e.target.value))}>{Array.from({ length: 24 }, (_x, h) => <option key={h} value={h}>{`${h % 12 || 12} ${h < 12 ? (ar ? 'ص' : 'am') : (ar ? 'م' : 'pm')}`}</option>)}</select>; }

function CopyRow({ label, value, ar }: { label: string; value: string; ar: boolean }) {
  const [done, setDone] = useState(false);
  return <div className="wa-copy"><span>{label}</span><code dir="ltr">{value}</code><button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => void navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 1800); })}>{done ? <Check size={14} /> : <Copy size={14} />} {done ? (ar ? 'انسخ' : 'Copied') : (ar ? 'نسخ' : 'Copy')}</button></div>;
}
function Connection({ c, webhook, canManage, busy, run, onConfig, ar }: { c: PublicWaConfig; webhook: string; canManage: boolean; busy: string | null; run: (k: string, job: () => Promise<void>) => Promise<void>; onConfig: (c: PublicWaConfig, note: string) => void; ar: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [edit, setEdit] = useState(!c.connected), [f, setF] = useState({ phoneNumberId: c.phoneNumberId, wabaId: c.wabaId, token: '', appSecret: '' });
  const field = (k: keyof typeof f, label: string, hint: string, secret = false) => <label className="admin-field"><span dir="ltr">{label}</span><input dir="ltr" type={secret ? 'password' : 'text'} autoComplete="off" spellCheck={false} value={f[k]} disabled={!canManage} placeholder={secret && c.connected ? '••••••••' : ''} onChange={e => setF({ ...f, [k]: e.target.value.trim() })} /><small>{hint}</small></label>;
  const connect = () => run('connect', async () => { const r = await api<{ config: PublicWaConfig }>('/api/admin/whatsapp/settings', { method: 'POST', json: f }); setF(x => ({ ...x, token: '', appSecret: '' })); setEdit(false); onConfig(r.config, tt('Connected.', `تم الربط: ${r.config.displayPhone}`)); });
  return <Card title={tt('Shop number', 'رقم المتجر')} icon={<KeyRound size={16} />} action={c.connected && canManage ? <div className="wa-actions"><button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => setEdit(v => !v)}>{edit ? tt('Close', 'إغلاق') : tt('Change keys', 'تغيير المفاتيح')}</button><button type="button" className="admin-btn admin-btn-danger-ghost admin-btn-sm" disabled={busy !== null} onClick={() => { if (window.confirm(tt('Disconnect the number? Sending stops; chats are kept.', 'تفصل الرقم؟ يتوقف الإرسال، والمحادثات تبقى محفوظة.'))) void run('off', async () => { const r = await api<{ config: PublicWaConfig }>('/api/admin/whatsapp/settings', { method: 'DELETE' }); setEdit(true); onConfig(r.config, tt('Disconnected.', 'انفصل الرقم.')); }); }}><Unplug size={14} /> {tt('Disconnect', 'فصل')}</button></div> : null}>
    {c.connected && <div className="wa-connected"><BadgeCheck size={22} /><div><b dir="ltr">{c.displayPhone || c.phoneNumberId}</b><span>{c.verifiedName}</span></div></div>}
    {edit && <>
      <ol className="int-steps">
        <li><i>1</i><span>{tt('Open ', 'افتح ')}<a href="https://developers.facebook.com/apps" target="_blank" rel="noreferrer">Meta for Developers <ExternalLink size={12} /></a>{tt(', open your app, then WhatsApp → API Setup. Copy the two IDs.', '، ادخل على التطبيق، وبعدها WhatsApp ← API Setup، وانسخ الرقمين تحت.')}</span></li>
        <li><i>2</i><span>{tt('In Business Settings → System users, create a token that never expires with whatsapp_business_messaging and whatsapp_business_management.', 'من Business Settings ← System users سوّي token دائم (Never expire) بصلاحيتين: ')}{ar && <><code dir="ltr">whatsapp_business_messaging</code> {'و'}<code dir="ltr">whatsapp_business_management</code></>}</span></li>
        <li><i>3</i><span>{tt('App settings → Basic: copy the App secret.', 'App settings ← Basic: انسخ App secret.')}</span></li>
      </ol>
      <div className="admin-form-grid">{field('phoneNumberId', 'Phone number ID', tt('Digits only. Not the phone number itself.', 'أرقام بس، مو رقم الهاتف نفسه.'))}{field('wabaId', 'WhatsApp Business Account ID', tt('On the same page.', 'بنفس الصفحة.'))}{field('token', 'Access token', tt('Stored encrypted and never shown again.', 'ينحفظ مشفّر وما ينعرض مرة ثانية.'), true)}{field('appSecret', 'App secret', tt('Proves that incoming messages really come from Meta.', 'يثبت إن الرسائل الواصلة جاية من Meta فعلاً.'), true)}</div>
      {canManage && <button type="button" className="admin-btn admin-btn-primary" disabled={busy !== null || !f.phoneNumberId || !f.wabaId || (!c.connected && (!f.token || !f.appSecret))} onClick={() => void connect()}>{busy === 'connect' ? <LoaderCircle size={15} className="spin" /> : <KeyRound size={15} />} {tt('Check and connect', 'افحص واربط')}</button>}
    </>}
    {c.verifyToken && <div className="wa-hook"><b>{tt('To receive replies and delivery ticks', 'حتى توصلك الردود وعلامات الوصول')}</b><p>{tt('In the app: WhatsApp → Configuration → Webhook → Edit. Paste both, then turn on: messages, message_template_status_update, template_category_update, user_preferences.', 'بالتطبيق: WhatsApp ← Configuration ← Webhook ← Edit. الصق الاثنين، وبعدها فعّل: messages و message_template_status_update و template_category_update و user_preferences.')}</p><CopyRow label="Callback URL" value={webhook} ar={ar} /><CopyRow label="Verify token" value={c.verifyToken} ar={ar} /></div>}
  </Card>;
}

function EventRow({ event, def, versions, on, connected, canManage, samples, footer, ar, busy, onToggle, onSubmit }: { event: WaEvent; def: EventDef; versions: TemplateRow[]; on: boolean; connected: boolean; canManage: boolean; samples: Record<string, string>; footer: string; ar: boolean; busy: string | null; onToggle: (v: boolean) => void; onSubmit: (body: string) => Promise<void> }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const latest = versions[0], live = versions.find(v => v.status === 'APPROVED');
  const [open, setOpen] = useState(false), [body, setBody] = useState(latest?.body ?? def.body);
  const state = latest ? REVIEW[latest.status] ?? { ar: latest.status, en: latest.status, tone: 'wait' } : { ar: 'ما انرسل للمراجعة', en: 'Not sent for review', tone: 'off' };
  const parts = body.split(/(\{[^{}\s]+\})/g), changed = body.trim() !== (latest?.body ?? '').trim();
  return <section className={`wa-event${open ? ' is-open' : ''}`}>
    <header>
      {def.auto ? <Toggle on={on} disabled={!canManage} label={ar ? def.ar : def.en} onChange={onToggle} /> : <span className="wa-manual">{tt('By button', 'يدوي')}</span>}
      <button type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}><span><b>{ar ? def.ar : def.en}</b><small>{ar ? def.whenAr : def.whenEn}</small></span><span className={`wa-review tone-${state.tone}`}>{ar ? state.ar : state.en}{live && latest !== live ? tt(' · old text in use', ' · القديم شغال') : ''}</span><ChevronDown size={16} /></button>
    </header>
    {open && <div className="wa-editor">
      <div className="wa-edit">
        {latest?.status === 'REJECTED' && <p className="wa-error">{tt('Rejected by Meta', 'رفضته Meta')}{latest.reason ? `: ${latest.reason}` : ''}. {tt('Change the wording and send it again.', 'عدّل الصياغة وابعثه من جديد.')}</p>}
        <label className="admin-field"><span>{tt('Text', 'النص')}</span><textarea rows={9} dir="rtl" value={body} disabled={!canManage} maxLength={900} onChange={e => setBody(e.target.value)} /></label>
        <p className="wa-hint">{tt('Filled in for each customer:', 'تنكتب تلقائياً لكل زبون:')} {def.vars.map(v => <code key={v}>{`{${v}}`}</code>)}</p>
        <p className="wa-hint">{def.category === 'MARKETING' ? tt('Promotional message: costs more than order updates.', 'رسالة دعائية: كلفتها أعلى من رسائل الطلبات.') : tt('Order update: the cheaper kind.', 'رسالة خدمة: الصنف الأرخص.')}</p>
        {canManage && <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" disabled={busy !== null || !connected || (!!latest && !changed && latest.status !== 'REJECTED')} onClick={() => void onSubmit(body)}>{busy === `t-${event}` ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />} {latest ? tt('Send the new text for review', 'ابعث النص الجديد للمراجعة') : tt('Send for review', 'ابعثه للمراجعة')}</button>}
      </div>
      <div className="wa-phone" aria-label={tt('How the customer sees it', 'شلون يشوفها الزبون')}><div className="wa-phone-msg"><p dir="rtl">{parts.map((p, i) => /^\{.+\}$/.test(p) ? <b key={i}>{samples[p.slice(1, -1)] ?? p}</b> : p)}</p><small>{footer}</small></div>{def.buttons.map(b => <span key={b.text} className="wa-phone-btn">{b.type === 'url' && <ExternalLink size={13} />}{b.text}</span>)}</div>
    </div>}
  </section>;
}
