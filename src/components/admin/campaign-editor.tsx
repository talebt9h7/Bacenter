'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarClock, ChartNoAxesColumn, Copy, ExternalLink, ImagePlus, LoaderCircle, MessageSquareText, Pause, Play, Reply, Save, Send, Smartphone, Square, Trash2, X } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { EditorOptions, Option } from '@/lib/marketing/data';
import type { Starter } from '@/lib/marketing/starters';
import { mediaSrc } from '@/lib/types';
import { everyone, type Audience, type Reach } from '@/lib/whatsapp/audience-rules';
import type { CampaignView } from '@/lib/whatsapp/campaigns';
import type { Mode } from '@/lib/whatsapp/config';
import { api, Modal, useFlash } from './ui';
import { Card, fmt, PageHero } from './dash-ui';
import { CampaignStatus, moment, Notice, ordersText, people } from './marketing-ui';
import './whatsapp.css';
import './marketing.css';
import './marketing-nasaq.css';

type Form = { name: string; audience: Audience; body: string; image: string; buttonText: string; target: string; couponCode: string; dailyLimit: number };
type Props = { view: CampaignView | null; start: Starter | null; options: EditorOptions; reach: Reach; canManage: boolean; connected: boolean; mode: Mode; testPhone: string; costUsd: number; exchangeRate: number };
const STOP = 'إيقاف العروض', FOOTER = 'أور للجلود · لإيقاف العروض اكتب: ايقاف العروض';
const formOf = (v: CampaignView | null, s: Starter | null): Form => v ? { name: v.campaign.name, audience: v.campaign.audience, body: v.campaign.body, image: v.campaign.image, buttonText: v.campaign.buttonText, target: v.campaign.target, couponCode: v.campaign.couponCode, dailyLimit: v.campaign.dailyLimit }
  : { name: s?.ar ?? '', audience: s?.audience ?? everyone, body: s?.body ?? 'مرحباً {الاسم}،\n', image: '', buttonText: s?.buttonText ?? '', target: s?.target ?? '/', couponCode: '', dailyLimit: 200 };

/** One campaign from the first draft to its results. */
export function CampaignEditor({ view: initial, start, options, reach: firstReach, canManage, connected, mode, testPhone, costUsd, exchangeRate }: Props) {
  const { language } = useLanguage(), ar = language === 'ar', tt = (en: string, a: string) => (ar ? a : en), router = useRouter();
  const { flash, success, fail } = useFlash();
  const [view, setView] = useState(initial), [form, setForm] = useState<Form>(() => formOf(initial, start)), [saved, setSaved] = useState(() => JSON.stringify(formOf(initial, null)));
  const [reach, setReach] = useState(firstReach), [counting, setCounting] = useState(false), [busy, setBusy] = useState<string | null>(null), [schedule, setSchedule] = useState(false), [coupons, setCoupons] = useState(options.coupons), [newCoupon, setNewCoupon] = useState(false);
  const c = view?.campaign, status = c?.status ?? 'draft', textOpen = canManage && ['draft', 'rejected'].includes(status), open = canManage && ['draft', 'rejected', 'review', 'ready', 'scheduled'].includes(status), started = !!c?.startedAt, dirty = !c || JSON.stringify(form) !== saved;
  const set = (patch: Partial<Form>) => setForm(f => ({ ...f, ...patch })), aim = (patch: Partial<Audience>) => { setCounting(true); set({ audience: { ...form.audience, ...patch } }); };
  const costOf = (n: number) => `${fmt(n * costUsd * exchangeRate)} ${tt('IQD', 'د.ع')}`;
  const take = (v: CampaignView) => { setView({ campaign: v.campaign, stats: v.stats, issues: v.issues, end: v.end }); const f = formOf(v, null); setForm(f); setSaved(JSON.stringify(f)); };

  // The counter follows the filters.
  const audienceKey = JSON.stringify(form.audience), first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    let live = true;
    const t = setTimeout(() => api<{ reach: Reach }>('/api/admin/marketing/audience', { method: 'POST', json: { audience: JSON.parse(audienceKey) } }).then(r => { if (live) setReach(r.reach); }).catch(() => {}).finally(() => { if (live) setCounting(false); }), 300);
    return () => { live = false; clearTimeout(t); };
  }, [audienceKey]);
  // Meta's answer and the results arrive by themselves.
  const id = c?.id, watching = ['review', 'scheduled', 'sending'].includes(status);
  useEffect(() => {
    if (!id || !watching) return;
    const t = setInterval(() => { if (!document.hidden) api<CampaignView>(`/api/admin/marketing/campaigns/${id}`).then(v => setView({ campaign: v.campaign, stats: v.stats, issues: v.issues, end: v.end })).catch(() => {}); }, 10_000);
    return () => clearInterval(t);
  }, [id, watching]);

  const run = async (key: string, job: () => Promise<void>) => { setBusy(key); try { await job(); } catch (e) { fail(e); } finally { setBusy(null); } };
  const store = async () => {
    if (!c) { const r = await api<{ campaign: { id: number } }>('/api/admin/marketing/campaigns', { method: 'POST', json: form }); const v = await api<CampaignView>(`/api/admin/marketing/campaigns/${r.campaign.id}`); take(v); window.history.replaceState(null, '', `/admin/marketing/campaigns/${r.campaign.id}`); return r.campaign.id; }
    if (dirty) take(await api<CampaignView>(`/api/admin/marketing/campaigns/${c.id}`, { method: 'PUT', json: form }));
    return c.id;
  };
  const act = async (action: string, extra: Record<string, unknown> = {}) => { const r = await api<CampaignView & { count?: number; phone?: string; id?: number }>(`/api/admin/marketing/campaigns/${await store()}`, { method: 'POST', json: { action, ...extra } }); if (action !== 'copy') take(r); return r; };
  const save = () => run('save', async () => { await store(); success(tt('Saved.', 'انحفظت.')); });
  const submit = () => run('submit', async () => { await act('submit'); success(tt('Sent to Meta. The answer shows here.', 'راح النص لـMeta، والجواب يطلع هنا لوحده.')); });
  const test = () => run('test', async () => { const r = await act('test'); success(tt(`Sent to ${r.phone}.`, `انرسلت على رقمك ${r.phone}.`)); });
  const days = Math.max(1, Math.ceil(reach.ready / form.dailyLimit));
  const send = () => { if (!window.confirm(tt(`Send to ${reach.ready} people now? Estimated cost ${costOf(reach.ready)}. Messages already sent cannot be taken back.`, `ترسل هسه إلى ${people(reach.ready, true)}؟\nالكلفة التقديرية ${costOf(reach.ready)}.\nالرسائل اللي تنرسل ما ترجع.`))) return; void run('start', async () => { const r = await act('start'); success(tt(`Sending to ${r.count}.`, `بدت تنرسل إلى ${people(r.count ?? 0, true)}.`)); }); };
  const stop = () => { if (!window.confirm(tt('Stop for good? People who have not received it will not.', 'تلغي الباقي نهائياً؟ اللي بعد ما وصلته ما راح توصله.'))) return; void run('stop', async () => { await act('stop'); success(tt('Stopped.', 'انلغى الباقي.')); }); };
  const remove = () => { if (!c || !window.confirm(tt('Delete this campaign?', 'تمسح هذه الحملة؟'))) return; void run('delete', async () => { await api(`/api/admin/marketing/campaigns/${c.id}`, { method: 'DELETE' }); router.push('/admin/marketing'); router.refresh(); }); };
  const copyOf = () => run('copy', async () => { const r = await act('copy'); if (r.id) router.push(`/admin/marketing/campaigns/${r.id}`); });
  const icon = (k: string, node: ReactNode) => (busy === k ? <LoaderCircle size={15} className="spin" /> : node);

  return <main className="admin-page dash mk-page">
    {flash}
    <PageHero eyebrow={<Link href="/admin/marketing" className="wa-crumb"><ArrowRight size={14} /> {tt('Campaigns', 'الحملات')}</Link>} title={c ? c.name : tt('New campaign', 'حملة جديدة')} description={started ? tt(`Started ${moment(c!.startedAt!, false)}`, `بدت ${moment(c!.startedAt!, true)}`) : undefined} actions={<CampaignStatus status={status} ar={ar} />} />
    {status === 'rejected' && <Notice tone="bad"><b>{tt('Meta refused this text:', 'Meta رفضت النص:')}</b> {c?.reason}. {tt('Change it and send it again.', 'عدّله وأرسله مرة ثانية.')}</Notice>}
    {status === 'paused' && <Notice tone="bad"><b>{tt('On hold:', 'موقوفة:')}</b> {c?.reason}</Notice>}
    {status === 'ready' && c?.reason && <Notice tone="warn">{tt('The scheduled start did not happen:', 'الموعد المجدول ما صار:')} {c.reason}</Notice>}
    {!connected && !started && <Notice tone="warn">{tt('You can write and save now. Sending needs the shop’s number connected.', 'اكتب واحفظ هسه. الإرسال يحتاج ربط رقم المتجر.')} <Link href="/admin/whatsapp/setup">{tt('Connect it', 'اربطه')}</Link></Notice>}
    {started && view?.stats && <Results view={view} ar={ar} costOf={costOf} />}
    <div className="mk-editor">
      <div className="mk-steps">
        {!started && <Card title={tt('Who receives it', 'منو توصله')} icon={<span className="mk-num">1</span>}>
          <fieldset disabled={!open} className="mk-fields">
            <Chips label={tt('Bought from', 'اشترى من')} options={options.categories} value={form.audience.bought} onChange={bought => aim({ bought, notBought: form.audience.notBought.filter(x => !bought.includes(x)) })} ar={ar} />
            <Chips label={tt('Has not bought from', 'ما اشترى من')} options={options.categories} value={form.audience.notBought} onChange={notBought => aim({ notBought, bought: form.audience.bought.filter(x => !notBought.includes(x)) })} ar={ar} />
            <div className="mk-grid">
              <label className="admin-field"><span>{tt('Number of orders', 'عدد الطلبات')}</span><select value={form.audience.orders} onChange={e => aim({ orders: e.target.value as Audience['orders'] })}><option value="any">{tt('Any', 'أي عدد')}</option><option value="one">{tt('Bought once', 'مرة وحدة')}</option><option value="repeat">{tt('Twice or more', 'مرتين أو أكثر')}</option></select></label>
              <label className="admin-field"><span>{tt('Last order', 'آخر طلب')}</span><select value={form.audience.olderThan ? `o${form.audience.olderThan}` : form.audience.newerThan ? `n${form.audience.newerThan}` : ''} onChange={e => aim({ olderThan: e.target.value[0] === 'o' ? Number(e.target.value.slice(1)) : 0, newerThan: e.target.value[0] === 'n' ? Number(e.target.value.slice(1)) : 0 })}>
                <option value="">{tt('Any time', 'أي وقت')}</option>{[14, 30, 60].map(n => <option key={n} value={`n${n}`}>{tt(`In the last ${n} days`, `خلال آخر ${n} يوم`)}</option>)}{[30, 45, 60, 90].map(n => <option key={n} value={`o${n}`}>{tt(`${n} days ago or more`, `قبل ${n} يوم أو أكثر`)}</option>)}</select></label>
              <label className="admin-field"><span>{tt('Total spent, at least (IQD)', 'مجموع مشترياته، على الأقل (د.ع)')}</span><input type="number" inputMode="numeric" min={0} step={1000} value={form.audience.minSpent || ''} placeholder={tt('Any amount', 'أي مبلغ')} onChange={e => aim({ minSpent: Math.max(0, Number(e.target.value) || 0) })} /></label>
            </div>
            <Chips label={tt('Governorate', 'المحافظة')} options={options.governorates} value={form.audience.governorates} onChange={governorates => aim({ governorates })} ar={ar} />
          </fieldset>
          <p className="wa-hint">{tt('Left empty, a filter means anyone.', 'أي خيار تتركه فارغ يعني الكل.')}</p>
        </Card>}
        <Card title={started ? tt('The message', 'الرسالة') : tt('What it says', 'شنو مكتوب بيها')} icon={started ? <MessageSquareText size={16} /> : <span className="mk-num">2</span>} delay={40}>
          {!textOpen && open && <p className="wa-lead">{status === 'review' ? tt('Meta is reading the text, so it cannot change now.', 'Meta تراجع النص، فما يتغير هسه.') : tt('Meta approved this text. To change it, copy the campaign.', 'Meta وافقت على هذا النص. إذا تريد تغيره، انسخ الحملة.')}</p>}
          {textOpen ? <div className="mk-fields">
            <label className="admin-field"><span>{tt('Campaign name, only you see it', 'اسم الحملة، يطلع إلك بس')}</span><input value={form.name} maxLength={80} onChange={e => set({ name: e.target.value })} /></label>
            <Photo value={form.image} onChange={image => set({ image })} products={options.products} ar={ar} />
            <div className="admin-field"><span id="mk-body-label">{tt('Text', 'النص')}</span><textarea aria-labelledby="mk-body-label" value={form.body} rows={7} maxLength={900} dir="rtl" onChange={e => set({ body: e.target.value })} />
              <small className="mk-tokens">{tt('Insert:', 'ضيف:')} {['الاسم', ...(form.couponCode ? ['الكود'] : [])].map(t => <button key={t} type="button" className="mk-token" disabled={form.body.includes(`{${t}}`)} onClick={() => set({ body: `${form.body.trimEnd()} {${t}} ` })}>{t}</button>)}<span dir="ltr">{form.body.length}/900</span></small></div>
            <div className="mk-grid two">
              <Target value={form.target} onChange={target => set({ target })} options={options} ar={ar} />
              <label className="admin-field"><span>{tt('Button words', 'كلام الزر')}</span><input value={form.buttonText} maxLength={20} onChange={e => set({ buttonText: e.target.value })} /></label>
            </div>
            <div className="mk-coupon"><label className="admin-field"><span>{tt('Discount code', 'كود خصم')}</span><select value={form.couponCode} onChange={e => set({ couponCode: e.target.value })}><option value="">{tt('No discount', 'بدون خصم')}</option>{form.couponCode && !coupons.some(x => x.code === form.couponCode) && <option value={form.couponCode}>{form.couponCode}</option>}{coupons.map(x => <option key={x.code} value={x.code}>{`${x.code} · ${x.type === 'percent' ? `${x.value}%` : `${fmt(x.value)} ${tt('IQD', 'د.ع')}`}`}</option>)}</select></label>
              <button type="button" className="admin-btn admin-btn-ghost" onClick={() => setNewCoupon(true)}>{tt('New code', 'كود جديد')}</button></div>
          </div> : <p className="wa-hint">{tt('Button opens:', 'الزر يفتح:')} <a className="admin-link" href={form.target} target="_blank" rel="noreferrer" dir="ltr">{form.target} <ExternalLink size={12} /></a>{form.couponCode && <> · {tt('Code', 'الكود')} <b dir="ltr">{form.couponCode}</b></>}</p>}
        </Card>
        {!started && canManage && <Card title={tt('Send', 'الإرسال')} icon={<span className="mk-num">3</span>} delay={80}>
          {open && <label className="admin-field mk-limit"><span>{tt('People per day', 'كم شخص باليوم')}</span><input type="number" min={10} max={2000} value={form.dailyLimit || ''} onChange={e => set({ dailyLimit: Number(e.target.value) })} /><small>{tt('A new number may write to 250 different people a day, order messages included. 200 leaves room for them.', 'الرقم الجديد مسموح له 250 شخص باليوم، ومنهم رسائل الطلبات. 200 تترك مجال إلها.')}</small></label>}
          <p className="wa-hint">{tt('Goes out between 10 am and 9 pm, Baghdad time.', 'تنرسل بين 10 الصبح و9 بالليل بتوقيت بغداد.')}{reach.ready > form.dailyLimit && form.dailyLimit > 0 ? ` ${tt(`Takes ${days} days.`, `تكمل خلال ${days === 2 ? 'يومين' : `${days} أيام`}.`)}` : ''}</p>
          {status === 'scheduled' && c?.sendAt && <Notice tone="info">{tt(`Starts ${moment(c.sendAt, false)}.`, `تبدي ${moment(c.sendAt, true)}.`)} {tt('The list of people is taken at that moment.', 'قائمة الناس تنحسب بهذا الوقت.')}</Notice>}
          <div className="wa-actions mk-actions">
            {textOpen && <><button type="button" className="admin-btn admin-btn-primary" disabled={!!busy || !connected} onClick={() => void submit()}>{icon('submit', <Send size={15} />)} {tt('Send the text to Meta for approval', 'أرسل النص لموافقة Meta')}</button><button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy || !dirty} onClick={() => void save()}>{icon('save', <Save size={15} />)} {tt('Save draft', 'احفظ مسودة')}</button></>}
            {status === 'review' && <p className="wa-lead mk-wait"><LoaderCircle size={15} className="spin" /> {tt('Waiting for Meta. Usually minutes, up to 24 hours.', 'ننتظر Meta. عادةً دقايق، وأقصاها 24 ساعة.')}</p>}
            {(status === 'ready' || status === 'scheduled') && <>
              {status === 'ready' && <><button type="button" className="admin-btn admin-btn-primary" disabled={!!busy || mode !== 'live' || !reach.ready} onClick={send}>{icon('start', <Send size={15} />)} {tt(`Send to ${reach.ready} now`, `أرسل هسه إلى ${people(reach.ready, true)}`)}</button>
                <button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy || mode !== 'live'} onClick={() => setSchedule(true)}><CalendarClock size={15} /> {tt('Pick a time', 'حدد موعد')}</button></>}
              {status === 'scheduled' && <button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy} onClick={() => void run('unschedule', async () => { await act('unschedule'); success(tt('The time is cancelled.', 'انلغى الموعد.')); })}><X size={15} /> {tt('Cancel the time', 'الغي الموعد')}</button>}
              <button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy || !testPhone} onClick={() => void test()}>{icon('test', <Smartphone size={15} />)} {tt('Try it on my phone', 'جربها على رقمي')}</button></>}
            {!textOpen && dirty && c && <button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy} onClick={() => void save()}>{icon('save', <Save size={15} />)} {tt('Save changes', 'حفظ التغييرات')}</button>}
          </div>
          {(status === 'ready' || status === 'scheduled') && mode !== 'live' && <p className="wa-error">{tt('WhatsApp is not live. Turn it on from its settings.', 'واتساب مو بوضع «شغّال للزباين». شغّله من الإعدادات.')}</p>}
          {status === 'ready' && mode === 'live' && !reach.ready && <p className="wa-error">{tt('Nobody can receive it now.', 'ماكو أحد توصله هسه.')}</p>}
        </Card>}
        {canManage && c && <div className="wa-actions">
          {status === 'sending' && <button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy} onClick={() => void run('pause', async () => { await act('pause'); success(tt('On hold.', 'توقفت مؤقتاً.')); })}><Pause size={15} /> {tt('Pause', 'وقفها مؤقتاً')}</button>}
          {status === 'paused' && <button type="button" className="admin-btn admin-btn-primary" disabled={!!busy} onClick={() => void run('resume', async () => { await act('resume'); success(tt('Continuing.', 'رجعت تكمل.')); })}><Play size={15} /> {tt('Continue', 'كمّلها')}</button>}
          {(status === 'sending' || status === 'paused') && <button type="button" className="admin-btn admin-btn-ghost danger" disabled={!!busy} onClick={stop}><Square size={14} /> {tt('Cancel the rest', 'الغي الباقي')}</button>}
          <button type="button" className="admin-btn admin-btn-ghost" disabled={!!busy} onClick={() => void copyOf()}><Copy size={15} /> {tt('Copy as a new campaign', 'انسخها كحملة جديدة')}</button>
          {['draft', 'rejected', 'review', 'ready'].includes(status) && <button type="button" className="admin-btn admin-btn-ghost danger" disabled={!!busy} onClick={remove}><Trash2 size={15} /> {tt('Delete', 'مسح')}</button>}
        </div>}
      </div>
      <aside className="mk-aside">
        {!started && <ReachBox reach={reach} busy={counting} cost={costOf(reach.ready)} ar={ar} />}
        <Preview form={form} ar={ar} />
      </aside>
    </div>
    {schedule && <Schedule ar={ar} onClose={() => setSchedule(false)} onPick={at => run('schedule', async () => { await act('schedule', { at }); setSchedule(false); success(tt('Scheduled.', 'تحدد الموعد.')); })} />}
    {newCoupon && <NewCoupon ar={ar} onClose={() => setNewCoupon(false)} onDone={x => { setCoupons(list => [x, ...list]); set({ couponCode: x.code, body: form.body.includes('{الكود}') ? form.body : form.body.trimEnd() + ' كود الخصم {الكود} ينكتب بصفحة إكمال الطلب.' }); setNewCoupon(false); }} />}
  </main>;
}

function Chips({ label, options, value, onChange, ar }: { label: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; ar: boolean }) {
  return <div className="admin-field" role="group" aria-label={label}><span>{label}</span><div className="mk-chips">{options.map(o => { const on = value.includes(o.value); return <button key={o.value} type="button" aria-pressed={on} className={on ? 'is-on' : ''} onClick={() => onChange(on ? value.filter(x => x !== o.value) : [...value, o.value])}>{ar ? o.ar : o.en}</button>; })}</div></div>;
}
/** From everyone who fits to those who will really get it, with the reason for each drop. */
function ReachBox({ reach: r, busy, cost, ar }: { reach: Reach; busy: boolean; cost: string; ar: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en), rows: [string, number, boolean][] = [[tt('Did not agree to offers', 'ما وافقوا على العروض'), r.matched - r.agreed, true], [tt('Got a campaign this week', 'وصلتهم حملة هذا الأسبوع'), r.recent, false], [tt('Have an order on the way', 'عندهم طلب بالطريق'), r.open, false]];
  return <section className={`mk-reachbox${busy ? ' is-busy' : ''}`} aria-live="polite">
    <p><strong>{fmt(r.ready)}</strong> {tt('will receive it', 'راح توصلهم')}</p>
    <dl><div><dt>{tt('Match your choice', 'ينطبق عليهم اختيارك')}</dt><dd>{fmt(r.matched)}</dd></div>{rows.map(([l, n, always]) => (n > 0 || always) && <div key={l} className="is-minus"><dt>{l}</dt><dd>{n > 0 ? `−${fmt(n)}` : 0}</dd></div>)}<div className="is-total"><dt>{tt('Estimated cost', 'الكلفة التقديرية')}</dt><dd>{cost}</dd></div></dl>
    {r.matched > 0 && !r.agreed && <Link href="/admin/marketing/audience">{tt('How to collect permission', 'شلون أجمع الموافقات')}</Link>}
  </section>;
}
function Preview({ form, ar }: { form: Form; ar: boolean }) {
  const text = form.body.replace(/\{الاسم\}/g, 'أحمد').replace(/\{الكود\}/g, form.couponCode || 'الكود');
  return <section><h3 className="mk-aside-title">{ar ? 'هيج توصل الزبون' : 'What the customer sees'}</h3><div className="wa-phone" dir="rtl">
    <div className="wa-phone-msg mk-msg">{form.image && <img src={mediaSrc(form.image, 640)} alt="" />}<p>{text.trim() || '…'}</p><small>{FOOTER}</small></div>
    <span className="wa-phone-btn"><ExternalLink size={14} /> {form.buttonText || '…'}</span><span className="wa-phone-btn"><Reply size={14} /> {STOP}</span>
  </div></section>;
}
function Photo({ value, onChange, products, ar }: { value: string; onChange: (v: string) => void; products: EditorOptions['products']; ar: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en), input = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [pick, setPick] = useState(false);
  const withPhoto = products.filter(p => /^\/api\/media\/\d+$/.test(p.image));
  async function upload(file?: File) { if (!file) return; setBusy(true); setError(''); try { const f = new FormData(); f.append('files', file); onChange((await api<{ urls: string[] }>('/api/admin/media', { method: 'POST', body: f })).urls[0]); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); if (input.current) input.current.value = ''; } }
  return <div className="admin-field"><span>{tt('Photo above the text', 'صورة فوق النص')}</span><div className="mk-photo">{value ? <img src={mediaSrc(value, 320)} alt="" /> : null}
    <input ref={input} type="file" accept="image/*" hidden onChange={e => void upload(e.target.files?.[0])} />
    <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <LoaderCircle size={14} className="spin" /> : <ImagePlus size={14} />} {tt('From my device', 'من جهازي')}</button>
    {withPhoto.length > 0 && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => setPick(true)}>{tt('From products', 'من المنتجات')}</button>}
    {value && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => onChange('')}><X size={14} /> {tt('Remove', 'شيلها')}</button>}</div>{error && <small className="wa-error">{error}</small>}
    {pick && <Modal title={tt('Product photos', 'صور المنتجات')} wide onClose={() => setPick(false)}><div className="mk-pick">{withPhoto.map(p => <button key={p.id} type="button" onClick={() => { onChange(p.image); setPick(false); }}><img src={mediaSrc(p.image, 320)} alt="" loading="lazy" /><span>{ar ? p.ar : p.en}</span></button>)}</div></Modal>}</div>;
}
function Target({ value, onChange, options, ar }: { value: string; onChange: (v: string) => void; options: EditorOptions; ar: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const known = useMemo(() => new Set(['/', '/products/category/all', ...options.categories.map(c => `/products/category/${c.value}`), ...options.products.map(p => `/products/${p.id}`)]), [options]);
  return <label className="admin-field"><span>{tt('Button opens', 'الزر يفتح')}</span><select value={value} onChange={e => onChange(e.target.value)}>
    <option value="/">{tt('Home page', 'الصفحة الرئيسية')}</option><option value="/products/category/all">{tt('All products', 'كل المنتجات')}</option>{!known.has(value) && <option value={value}>{value}</option>}
    <optgroup label={tt('Categories', 'الأقسام')}>{options.categories.map(c => <option key={c.value} value={`/products/category/${c.value}`}>{ar ? c.ar : c.en}</option>)}</optgroup>
    <optgroup label={tt('Pieces in stock', 'القطع المتوفرة')}>{options.products.map(p => <option key={p.id} value={`/products/${p.id}`}>{`${ar ? p.ar : p.en} · ${fmt(p.price)}`}</option>)}</optgroup></select></label>;
}
function Schedule({ ar, onClose, onPick }: { ar: boolean; onClose: () => void; onPick: (at: string) => Promise<void> }) {
  const tt = (en: string, a: string) => (ar ? a : en), day = (n: number) => new Date(Date.now() + n * 86400e3).toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' });
  const [date, setDate] = useState(() => day(1)), [hour, setHour] = useState('18'), [busy, setBusy] = useState(false);
  return <Modal title={tt('Pick a time', 'حدد موعد')} onClose={onClose}><div className="mk-grid two"><label className="admin-field"><span>{tt('Day', 'اليوم')}</span><input type="date" min={day(0)} max={day(89)} value={date} onChange={e => setDate(e.target.value)} /></label>
    <label className="admin-field"><span>{tt('Hour, Baghdad time', 'الساعة بتوقيت بغداد')}</span><select value={hour} onChange={e => setHour(e.target.value)}>{Array.from({ length: 11 }, (_x, i) => i + 10).map(h => <option key={h} value={String(h)}>{`${h % 12 || 12} ${h < 12 ? tt('am', 'الصبح') : h < 17 ? tt('pm', 'الظهر') : tt('pm', 'المسا')}`}</option>)}</select></label></div>
    <button type="button" className="admin-btn admin-btn-primary" disabled={!date || busy} onClick={() => { setBusy(true); void onPick(`${date}T${hour}:00:00+03:00`).finally(() => setBusy(false)); }}><CalendarClock size={15} /> {tt('Schedule', 'ثبّت الموعد')}</button></Modal>;
}
function NewCoupon({ ar, onClose, onDone }: { ar: boolean; onClose: () => void; onDone: (c: EditorOptions['coupons'][number]) => void }) {
  const tt = (en: string, a: string) => (ar ? a : en), [f, setF] = useState({ code: '', type: 'percent', value: '10', days: '7', minSubtotal: '' }), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function create() {
    setBusy(true); setError('');
    // Good until the end of the last day in Baghdad.
    const end = new Date(Date.now() + (Number(f.days) || 7) * 86400e3).toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' }), expiresAt = new Date(`${end}T23:59:59+03:00`).toISOString();
    try { const { item } = await api<{ item: { code: string; type: string; value: number; expiresAt: string | null } }>('/api/admin/coupons', { method: 'POST', json: { code: f.code, type: f.type, value: Number(f.value), minSubtotal: Number(f.minSubtotal) || 0, expiresAt, active: true } }); onDone({ code: item.code, type: item.type, value: item.value, expiresAt: item.expiresAt }); }
    catch (e) { const m = e instanceof Error ? e.message : String(e); setError(!ar ? m : /already exists/.test(m) ? 'هذا الكود موجود من قبل. اختار غيره.' : /between 1 and 100/.test(m) ? 'النسبة لازم تكون بين 1 و100.' : /discount amount/.test(m) ? 'اكتب مبلغ الخصم.' : /at least 3/.test(m) ? 'الكود لازم يكون 3 حروف أو أكثر.' : 'ما انسوى الكود. حاول مرة ثانية.'); setBusy(false); }
  }
  return <Modal title={tt('New discount code', 'كود خصم جديد')} onClose={onClose}><div className="mk-grid two">
    <label className="admin-field"><span>{tt('Code, English letters and numbers', 'الكود، حروف إنكليزية وأرقام')}</span><input dir="ltr" value={f.code} maxLength={20} placeholder="UR10" onChange={e => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '') })} /></label>
    <label className="admin-field"><span>{tt('Kind', 'النوع')}</span><select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option value="percent">{tt('Percent', 'نسبة مئوية')}</option><option value="fixed">{tt('Fixed amount (IQD)', 'مبلغ ثابت (د.ع)')}</option></select></label>
    <label className="admin-field"><span>{f.type === 'percent' ? tt('Discount %', 'الخصم %') : tt('Discount (IQD)', 'الخصم (د.ع)')}</span><input type="number" min={1} value={f.value} onChange={e => setF({ ...f, value: e.target.value })} /></label>
    <label className="admin-field"><span>{tt('Good for (days)', 'صالح كم يوم')}</span><input type="number" min={1} max={365} value={f.days} onChange={e => setF({ ...f, days: e.target.value })} /></label>
    <label className="admin-field"><span>{tt('Smallest order (IQD)', 'أقل مبلغ للطلب (د.ع)')}</span><input type="number" min={0} step={1000} value={f.minSubtotal} placeholder={tt('None', 'بدون')} onChange={e => setF({ ...f, minSubtotal: e.target.value })} /></label></div>
    {error && <p className="wa-error">{error}</p>}
    <button type="button" className="admin-btn admin-btn-primary" disabled={busy || f.code.length < 3} onClick={() => void create()}>{busy ? <LoaderCircle size={15} className="spin" /> : null} {tt('Create it', 'سوّي الكود')}</button></Modal>;
}
function Results({ view, ar, costOf }: { view: CampaignView; ar: boolean; costOf: (n: number) => string }) {
  const tt = (en: string, a: string) => (ar ? a : en), s = view.stats!, share = (n: number) => (s.sent ? Math.round((n / s.sent) * 100) : 0), money = (n: number) => `${fmt(n)} ${tt('IQD', 'د.ع')}`;
  const steps: [string, number][] = [[tt('Sent', 'انرسلت'), s.sent], [tt('Delivered', 'وصلت'), s.delivered], [tt('Read', 'انقرت'), s.read], [tt('Pressed the button', 'ضغطوا الزر'), s.clicked], [tt('Ordered through it', 'طلبوا عن طريقها'), s.direct]];
  return <Card title={tt('Results', 'النتائج')} icon={<ChartNoAxesColumn size={16} />} className="mk-results">
    {s.waiting > 0 && <p className="wa-lead">{tt(`${s.waiting} of ${s.total} still waiting`, `باقي ${fmt(s.waiting)} من ${fmt(s.total)}`)}{view.campaign.status === 'sending' && view.end ? tt(`, finishes around ${moment(view.end, false)}.`, `، وتكمل تقريباً ${moment(view.end, true)}.`) : '.'}</p>}
    <div className="mk-result-grid">
      <ol className="mk-funnel">{steps.map(([l, n]) => <li key={l}><span>{l}</span><i><em style={{ width: `${share(n)}%` }} /></i><b>{fmt(n)}</b><small>{share(n)}%</small></li>)}</ol>
      <dl className="mk-money">
        <div className="is-main"><dt>{tt('Direct sales', 'مبيعات مباشرة')}</dt><dd>{money(s.directRevenue)}</dd><p>{tt(`${ordersText(s.direct, false)} from people who pressed the button or used the code.`, s.direct ? `${ordersText(s.direct, true)} من ناس ضغطوا الزر أو استعملوا الكود.` : 'تنحسب من يطلب شخص ضغط الزر أو استعمل الكود.')}</p></div>
        <div><dt>{tt('All orders within 7 days', 'كل طلباتهم خلال 7 أيام')}</dt><dd>{money(s.revenue)}</dd><p>{tt(`${ordersText(s.orders, false)}. Some would have come anyway.`, s.orders ? `${ordersText(s.orders, true)}. بعضها جان يجي حتى بدون الحملة.` : 'بعد ما طلب أحد منهم.')}</p></div>
        <div><dt>{tt('Cost', 'الكلفة')}</dt><dd>{costOf(s.paid)}</dd><p>{tt(`${fmt(s.paid)} messages Meta charged for.`, `${fmt(s.paid)} رسالة حسبتها Meta.`)}</p></div>
        <div className={s.sent >= 20 && s.stops / s.sent >= 0.03 ? 'is-bad' : ''}><dt>{tt('Stopped offers', 'أوقفوا العروض')}</dt><dd>{fmt(s.stops)}</dd><p>{tt('At 5% the campaign stops by itself.', 'إذا وصلوا 5% الحملة توقف لوحدها.')}</p></div>
      </dl>
    </div>
    {view.issues.length > 0 && <div className="mk-issues"><h3>{tt('Who did not get it, and why', 'منو ما وصلته وليش')}</h3><ul>{view.issues.map(i => <li key={i.reason}><b>{fmt(i.n)}</b> {i.reason}</li>)}</ul></div>}
  </Card>;
}
