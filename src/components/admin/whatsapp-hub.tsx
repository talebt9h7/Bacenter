'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, Ban, CheckCheck, FileText, ImagePlus, LoaderCircle, MessageCircle, MessagesSquare, RotateCcw, Search, Send, Settings, Wallet, X } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import { mediaSrc } from '@/lib/types';
import { orderStatusT } from '@/lib/i18n';
import type { ContactRow, LogRow, MessageRow, Overview, Thread } from '@/lib/whatsapp/data';
import type { Mode } from '@/lib/whatsapp/config';
import { api, useFlash } from './ui';
import { Card, fmt, Kpi, PageHero } from './dash-ui';
import { clock, dayName, dayTime, eventName, MessageState, placeholder } from './whatsapp-ui';
import './whatsapp.css';

type Props = { tab: 'chats' | 'log'; mode: Mode; connected: boolean; canManage: boolean; canSetup: boolean; overview: Overview; exchangeRate: number; contacts: ContactRow[]; initialThread: Thread | null; log: { rows: LogRow[]; counts: Record<string, number>; state: string; page: number; pages: number } | null };
/** Admin → WhatsApp: conversations with customers and the record of every message the shop sent. */
export function WhatsAppHub(props: Props) {
  const { language } = useLanguage(), ar = language === 'ar', lang = ar ? 'ar' as const : 'en' as const;
  const tt = (en: string, a: string) => (ar ? a : en);
  const { overview: o, mode } = props;
  return <main className="admin-page dash wa-page">
    <PageHero eyebrow={tt('Sales', 'المبيعات')} title={tt('WhatsApp', 'واتساب')} description={tt('Answer customers and follow every order message from one place.', 'رد على الزباين وتابع كل رسالة انرسلت عن الطلبات من مكان واحد.')}
      actions={props.canSetup ? <div className="dash-quick"><Link href="/admin/whatsapp/setup" className="dash-btn"><Settings size={15} /> {tt('Settings', 'الإعدادات')}</Link></div> : null} />
    {!props.connected ? <Notice tone="warn">{tt('The shop’s number is not connected yet, so nothing is sent.', 'رقم المتجر بعده ما مربوط، فما تنرسل أي رسالة.')} {props.canSetup && <Link href="/admin/whatsapp/setup">{tt('Connect it', 'اربطه من الإعدادات')}</Link>}</Notice>
      : o.health ? <Notice tone="bad"><b>{tt('Automatic messages are on hold:', 'الرسائل التلقائية واقفة:')}</b> {o.health.message}. {tt('They continue on their own once it is fixed.', 'تكمل لوحدها من ينحل السبب.')}</Notice>
      : mode === 'off' ? <Notice tone="warn">{tt('Sending is off.', 'الإرسال متوقف.')}</Notice>
      : mode === 'test' ? <Notice tone="info">{tt('Test mode: only your test numbers receive messages.', 'وضع التجربة: الرسائل توصل لأرقام التجربة بس.')}</Notice>
      : o.late > 0 ? <Notice tone="warn">{tt(`${o.late} messages are late.`, `${o.late} رسائل متأخرة عن وقتها.`)}</Notice> : null}
    <div className="wa-tabbar"><nav className="admin-segmented wa-tabs" aria-label={tt('WhatsApp pages', 'أقسام واتساب')}><Link href="/admin/whatsapp" className={props.tab === 'chats' ? 'active' : ''}>{tt('Chats', 'المحادثات')}{o.waiting ? ` (${o.waiting})` : ''}</Link><Link href="/admin/whatsapp?tab=log" className={props.tab === 'log' ? 'active' : ''}>{tt('Message log', 'سجل الرسائل')}{o.failed ? ` · ${o.failed} ${tt('failed', 'فشلت')}` : ''}</Link></nav></div>
    {props.tab === 'log' && <section className="dash-kpis" data-cols="4">
      <Kpi lang={lang} icon={<MessagesSquare size={17} />} tone={o.waiting ? 'danger' : 'success'} label={tt('Unread chats', 'محادثات ما انقرت')} value={o.waiting} />
      <Kpi lang={lang} delay={50} icon={<CheckCheck size={17} />} tone="success" label={tt('Delivered this month', 'وصلت هذا الشهر')} value={o.delivered} note={tt(`of ${fmt(o.sent)} sent · ${fmt(o.read)} read`, `من ${fmt(o.sent)} انرسلت · ${fmt(o.read)} انقرت`)} />
      <Kpi lang={lang} delay={100} icon={<MessageCircle size={17} />} tone="blue" label={tt('Orders confirmed by button', 'طلبات أكدها الزبون بالزر')} value={o.confirmed} />
      <Kpi lang={lang} delay={150} icon={<Wallet size={17} />} tone="gold" label={tt('Estimated cost this month', 'الكلفة التقديرية هذا الشهر')} value={Math.round(o.costUsd * props.exchangeRate)} format={n => `${fmt(n)} د.ع`} note={`$${o.costUsd.toFixed(2)}`} />
    </section>}
    {props.tab === 'log' && props.log ? <Log {...props.log} ar={ar} canManage={props.canManage} /> : <Chats {...props} ar={ar} />}
  </main>;
}
function Notice({ tone, children }: { tone: 'warn' | 'bad' | 'info'; children: React.ReactNode }) { return <div className={`wa-notice tone-${tone}`} role="status"><AlertTriangle size={17} aria-hidden="true" /><p>{children}</p></div>; }

function Chats({ contacts: initial, initialThread, canManage, mode, ar }: Props & { ar: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [contacts, setContacts] = useState(initial), [open, setOpen] = useState<number | null>(initialThread?.contact.id ?? null), [data, setData] = useState<Thread | null>(initialThread);
  const [query, setQuery] = useState(''), [waiting, setWaiting] = useState(false);
  const { flash, fail } = useFlash();
  const current = useRef(open);
  const refreshList = useCallback(async () => { const q = new URLSearchParams(); if (query.trim()) q.set('q', query.trim()); if (waiting) q.set('waiting', '1'); const r = await api<{ contacts: ContactRow[] }>(`/api/admin/whatsapp/contacts?${q}`); setContacts(r.contacts); }, [query, waiting]);
  useEffect(() => { const t = setTimeout(() => void refreshList().catch(() => {}), 250); const every = setInterval(() => { if (!document.hidden) void refreshList().catch(() => {}); }, 15000); return () => { clearTimeout(t); clearInterval(every); }; }, [refreshList]);
  const read = useCallback((id: number) => { if (canManage) void api(`/api/admin/whatsapp/contacts/${id}`, { method: 'PATCH', json: { read: true } }).then(() => setContacts(list => list.map(c => c.id === id ? { ...c, unread: 0 } : c))).catch(() => {}); }, [canManage]);
  const load = useCallback(async (id: number) => { const t = await api<Thread>(`/api/admin/whatsapp/contacts/${id}`); if (current.current !== id) return; setData(t); if (t.contact.unread > 0) read(id); }, [read]);
  useEffect(() => { current.current = open; if (!open) return; void load(open).catch(fail); const t = setInterval(() => { if (!document.hidden) void load(open).catch(() => {}); }, 8000); return () => clearInterval(t);
    // `fail` is new on every render; only a different chat should reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, load]);
  const pick = (id: number | null) => { setOpen(id); if (id !== data?.contact.id) setData(null); window.history.replaceState(null, '', id ? `/admin/whatsapp?chat=${id}` : '/admin/whatsapp'); };
  return <>{flash}<section className={`wa-chat${open ? ' has-open' : ''}`}>
    <aside className="wa-list">
      <div className="wa-list-tools">
        <label className="admin-search wa-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={tt('Name, number or order', 'اسم، رقم، أو رقم الطلب')} aria-label={tt('Search chats', 'بحث بالمحادثات')} /></label>
        <label className="wa-only"><input type="checkbox" checked={waiting} onChange={e => setWaiting(e.target.checked)} /> {tt('Unread only', 'اللي ما انقرت بس')}</label>
      </div>
      {!contacts.length ? <p className="admin-empty">{query || waiting ? tt('No chat matches.', 'ماكو محادثة مطابقة.') : tt('No customer has written yet.', 'بعد ماكو زبون راسلك.')}</p>
        : <ul>{contacts.map(c => <li key={c.id}><button type="button" className={`${open === c.id ? 'is-open' : ''}${c.unread ? ' is-unread' : ''}`} aria-current={open === c.id ? 'true' : undefined} onClick={() => pick(c.id)}>
          <span className="wa-avatar" aria-hidden="true">{(c.name || c.username || '؟').trim().slice(0, 1)}</span>
          <span className="wa-row"><span className="wa-row-top"><b>{c.name || (c.username ? `@${c.username}` : c.phone) || tt('Hidden number', 'رقم مخفي')}</b>{c.at && <time>{dayName(c.at, ar) === tt('Today', 'اليوم') ? clock(c.at, ar) : dayName(c.at, ar)}</time>}</span>
            <span className="wa-row-end"><span className="wa-preview">{c.direction === 'out' ? tt('You: ', 'أنت: ') : ''}{c.preview}</span>{c.unread > 0 && <em>{c.unread}</em>}</span></span>
        </button></li>)}</ul>}
    </aside>
    {open && data ? <Conversation key={data.contact.id} data={data} ar={ar} canManage={canManage} sending={mode !== 'off'} onData={setData} onBack={() => pick(null)} /> : <div className="wa-none">{open ? <LoaderCircle size={22} className="spin" /> : <><MessagesSquare size={26} /><p>{tt('Choose a chat to read and reply.', 'اختار محادثة حتى تقرأها وترد.')}</p></>}</div>}
  </section></>;
}

function useCountdown(until: string | null, ar: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const left = until ? new Date(until).getTime() - now : 0;
  if (left <= 0) return null;
  const h = Math.floor(left / 3600e3), m = Math.floor((left % 3600e3) / 60e3);
  return ar ? (h ? `${h} ساعة و${m} دقيقة` : `${m} دقيقة`) : (h ? `${h}h ${m}m` : `${m}m`);
}
function Conversation({ data, ar, canManage, sending, onData, onBack }: { data: Thread; ar: boolean; canManage: boolean; sending: boolean; onData: (t: Thread) => void; onBack: () => void }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const { contact, messages, orders } = data;
  const [text, setText] = useState(''), [image, setImage] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const box = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null), count = messages.length;
  const left = useCountdown(contact.open ? contact.windowUntil : null, ar);
  const thumb = useMemo(() => image ? URL.createObjectURL(image) : '', [image]);
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);
  useEffect(() => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; }, [count]);
  async function post(init: Parameters<typeof fetch>[1]) {
    setBusy(true); setError('');
    try { const r = await fetch(`/api/admin/whatsapp/contacts/${contact.id}`, { method: 'POST', ...init }); const d = await r.json().catch(() => ({})); if (d.messages) onData(d); if (!r.ok) { setError(d.error || tt('Could not send.', 'ما انرسلت.')); return !!d.messages; } return true; }
    catch { setError(tt('No connection. Your message is still here.', 'ماكو اتصال. رسالتك باقية هنا.')); return false; } finally { setBusy(false); }
  }
  async function send() {
    if (busy || (!text.trim() && !image)) return;
    let ok: boolean;
    if (image) { const form = new FormData(); form.append('image', image); form.append('caption', text); ok = await post({ body: form }); } else ok = await post({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (ok) { setText(''); setImage(null); }
  }
  const followUp = (id: number) => post({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ followUp: id }) });
  async function toggleOut() { await api(`/api/admin/whatsapp/contacts/${contact.id}`, { method: 'PATCH', json: { optedOut: !contact.optedOut } }).catch(() => {}); onData({ ...data, contact: { ...contact, optedOut: !contact.optedOut } }); }
  const name = contact.name || (contact.username ? `@${contact.username}` : contact.phone) || tt('Hidden number', 'رقم مخفي');
  return <>
    <div className="wa-thread">
      <header><button type="button" className="admin-icon-btn wa-back" onClick={onBack} aria-label={tt('Back to chats', 'رجوع للمحادثات')}><ArrowRight size={19} /></button>
        <div><b>{name}</b>{contact.phone ? <a href={`tel:${contact.phone}`} dir="ltr">{contact.phone}</a> : <small>{tt('WhatsApp hides this customer’s number', 'واتساب يخفي رقم هذا الزبون')}</small>}</div>
        {contact.optedOut && <span className="admin-badge muted"><Ban size={12} /> {tt('Stopped messages', 'أوقف الرسائل')}</span>}
      </header>
      <div className="wa-messages" ref={box} tabIndex={0} aria-label={tt('Messages', 'الرسائل')}>{messages.map((m, i) => { const day = dayName(m.at, ar), first = i === 0 || dayName(messages[i - 1].at, ar) !== day; return <div key={m.id}>{first && <p className="wa-day">{day}</p>}<Bubble m={m} ar={ar} /></div>; })}</div>
      {canManage && <footer>
        {error && <p className="wa-error" role="alert">{error}</p>}
        {!sending ? <p className="wa-hint">{tt('Sending is off. Turn it on in Settings to reply.', 'الإرسال متوقف. شغّله من الإعدادات حتى ترد.')}</p>
          : left ? <>
            {image && <div className="wa-attach"><img src={thumb} alt="" /><span>{image.name}</span><button type="button" className="admin-icon-btn" aria-label={tt('Remove photo', 'شيل الصورة')} onClick={() => setImage(null)}><X size={16} /></button></div>}
            <div className="wa-compose">
              <input ref={file} type="file" accept="image/*" hidden onChange={e => { setImage(e.target.files?.[0] ?? null); e.target.value = ''; }} />
              <button type="button" className="admin-icon-btn" aria-label={tt('Add a photo', 'ضيف صورة')} disabled={busy} onClick={() => file.current?.click()}><ImagePlus size={20} /></button>
              <textarea rows={1} value={text} maxLength={4000} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); void send(); } }} placeholder={tt('Write a reply', 'اكتب ردك')} aria-label={tt('Reply', 'الرد')} />
              <button type="button" className="admin-btn admin-btn-primary" disabled={busy || (!text.trim() && !image)} onClick={() => void send()}>{busy ? <LoaderCircle size={16} className="spin" /> : <Send size={16} />} {tt('Send', 'إرسال')}</button>
            </div>
            <p className="wa-hint">{tt(`You can write freely for another ${left}.`, `تكدر تكتبله بحرية لمدة ${left}.`)}</p></>
          : <div className="wa-closed"><p>{tt('24 hours have passed since the customer’s last message, so WhatsApp only allows an approved message. Once they answer, you can write freely.', 'مرت 24 ساعة على آخر رسالة من الزبون، فواتساب يسمح برسالة موافق عليها بس. من يرد عليها، تكدر تكتبله بحرية.')}</p>
            {orders[0] ? <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" disabled={busy || contact.optedOut} onClick={() => void followUp(orders[0].id)}>{busy ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />} {tt(`Send a follow-up about ${orders[0].reference}`, `ابعث متابعة عن ${orders[0].reference}`)}</button> : null}</div>}
      </footer>}
    </div>
    <aside className="wa-side">
      <h3>{tt('Orders', 'طلباته')}</h3>
      {!orders.length ? <p className="wa-hint">{tt('No order with this number.', 'ماكو طلب بهذا الرقم.')}</p> : <ul>{orders.map(o => <li key={o.id}><Link href={`/admin/orders/${o.id}`}><span dir="ltr">{o.reference}</span><span className={`wa-order-status is-${o.status}`}>{orderStatusT(o.status as Parameters<typeof orderStatusT>[0], ar ? 'ar' : 'en')}</span></Link>
        {o.items.map((it, i) => <div key={i} className="wa-item">{it.image && <img src={mediaSrc(it.image, 160)} alt="" loading="lazy" />}<span>{it.name}<small>{it.color} ×{it.quantity}</small></span></div>)}
        <p><b>{fmt(o.total)} د.ع</b><small>{dayName(o.at, ar)}</small></p></li>)}</ul>}
      {canManage && <button type="button" className="admin-link" onClick={() => void toggleOut()}><Ban size={13} /> {contact.optedOut ? tt('Allow automatic messages again', 'رجّع الرسائل التلقائية') : tt('Stop automatic messages to them', 'أوقف الرسائل التلقائية عنه')}</button>}
    </aside>
  </>;
}
const LINK = /(https?:\/\/[^\s]+)/g;
function Bubble({ m, ar }: { m: MessageRow; ar: boolean }) {
  const src = `/api/admin/whatsapp/media/${m.id}`, kind = m.media ? m.type : '';
  const who = m.direction === 'in' ? (m.action ? (ar ? 'ضغط زر' : 'Pressed a button') : '') : m.kind === 'event' ? `${m.sentBy ?? (ar ? 'تلقائي' : 'Automatic')} · ${eventName(m.event, ar)}` : m.kind === 'auto' ? (ar ? 'رد تلقائي' : 'Automatic reply') : m.kind === 'phone' ? (ar ? 'من تطبيق الموبايل' : 'From the phone app') : m.sentBy;
  return <article className={`wa-bubble is-${m.direction}${m.status === 'failed' ? ' is-failed' : ''}`}>
    {who && <small className="wa-who">{who}</small>}
    {kind === 'image' || kind === 'sticker' ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={placeholder(m, ar)} loading="lazy" className={kind === 'sticker' ? 'is-sticker' : ''} /></a> : kind === 'audio' ? <audio controls preload="none" src={src} /> : kind === 'video' ? <video controls preload="none" src={src} /> : kind === 'document' ? <a className="wa-file" href={src} target="_blank" rel="noreferrer"><FileText size={17} /> {m.media?.name || placeholder(m, ar)}</a> : null}
    {m.body ? <p dir="auto" data-raw>{m.body.split(LINK).map((part, i) => /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part)}</p> : !m.media && <p className="wa-hint">{placeholder(m, ar)}</p>}
    <footer><time>{clock(m.at, ar)}</time>{m.direction === 'out' && <MessageState status={m.status} ar={ar} title={m.error ?? undefined} />}</footer>
    {m.status === 'failed' && m.error && <small className="wa-error">{m.error}</small>}
  </article>;
}

function Log({ rows: initial, counts, state, page, pages, ar, canManage }: NonNullable<Props['log']> & { ar: boolean; canManage: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [rows, setRows] = useState(initial), [source, setSource] = useState(initial), [busy, setBusy] = useState<number | null>(null);
  if (source !== initial) { setSource(initial); setRows(initial); }
  const { flash, success, fail } = useFlash();
  const tabs: [string, string][] = [['all', tt('All', 'الكل')], ['waiting', tt('Waiting', 'بالانتظار')], ['sent', tt('Sent', 'انرسلت')], ['failed', tt('Failed', 'فشلت')], ['skipped', tt('Not sent', 'ما انرسلت')]];
  async function retry(r: LogRow) {
    setBusy(r.id);
    try { const x = await api<{ status: string }>(`/api/admin/whatsapp/messages/${r.id}`, { method: 'POST' }); setRows(list => list.map(m => m.id === r.id ? { ...m, status: x.status, error: null } : m)); success(tt('Sent again.', 'انرسلت من جديد.')); }
    catch (e) { fail(e); } finally { setBusy(null); }
  }
  return <Card title={tt('Every message the shop sent', 'كل رسالة طلعت من المتجر')} icon={<CheckCheck size={16} />}>{flash}
    <nav className="admin-segmented wa-tabs" aria-label={tt('Filter', 'تصفية')}>{tabs.map(([k, label]) => <Link key={k} href={`/admin/whatsapp?tab=log${k === 'all' ? '' : `&state=${k}`}`} className={state === k ? 'active' : ''}>{label} ({fmt(counts[k] ?? 0)})</Link>)}</nav>
    {!rows.length ? <p className="admin-empty">{tt('Nothing here.', 'ماكو شي هنا.')}</p> : <ul className="wa-log">{rows.map(r => <li key={r.id}>
      <div className="wa-log-who"><Link href={`/admin/whatsapp?chat=${r.contactId}`}>{r.name || r.phone || tt('Customer', 'زبون')}</Link><small dir="ltr">{r.phone}</small></div>
      <div className="wa-log-what"><b>{r.kind === 'event' ? eventName(r.event, ar) : r.kind === 'auto' ? tt('Automatic reply', 'رد تلقائي') : tt('Staff reply', 'رد موظف')}{r.reference && r.orderId && <Link href={`/admin/orders/${r.orderId}`} dir="ltr">{r.reference}</Link>}</b><p>{r.error && ['failed', 'skipped', 'queued'].includes(r.status) ? r.error : r.body || (r.status === 'queued' ? tt(`Goes out ${dayTime(r.sendAfter, ar)}`, `تنرسل ${dayTime(r.sendAfter, ar)}`) : '')}</p></div>
      <div className="wa-log-end"><MessageState status={r.status} ar={ar} label /><small>{dayTime(r.at, ar)}</small></div>
      <div className="wa-log-act">{canManage && r.status === 'failed' && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy !== null} onClick={() => void retry(r)}>{busy === r.id ? <LoaderCircle size={13} className="spin" /> : <RotateCcw size={13} />} {tt('Try again', 'أعد الإرسال')}</button>}</div>
    </li>)}</ul>}
    {pages > 1 && <nav className="admin-pager" aria-label={tt('Pages', 'الصفحات')}>{page > 1 && <Link className="admin-btn admin-btn-ghost admin-btn-sm" href={`/admin/whatsapp?tab=log&state=${state}&page=${page - 1}`}>{tt('Newer', 'الأحدث')}</Link>}<span>{tt(`Page ${page} of ${pages}`, `صفحة ${page} من ${pages}`)}</span>{page < pages && <Link className="admin-btn admin-btn-ghost admin-btn-sm" href={`/admin/whatsapp?tab=log&state=${state}&page=${page + 1}`}>{tt('Older', 'الأقدم')}</Link>}</nav>}
  </Card>;
}
