'use client';
import Link from '@/components/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, Ban, Bell, BellOff, ChevronDown, Copy, Download, ExternalLink, FileText, LoaderCircle, MessagesSquare, Pause, Play, Plus, Reply, RotateCcw, Search, Send, ShoppingBag, X } from 'lucide-react';
import { orderStatusT } from '@/lib/i18n';
import { mediaSrc } from '@/lib/types';
import type { ContactRow, MessageRow, Thread } from '@/lib/whatsapp/data';
import { api, useFlash } from './ui';
import { fmt } from './dash-ui';
import { Composer, EMOJI, type Outgoing } from './whatsapp-composer';
import { alertsOn, chime, LIVE_EVENT, OPEN_EVENT, setAlerts } from './whatsapp-live';
import { clock, dayName, eventName, MessageState, placeholder } from './whatsapp-ui';

/** A message on its way: shown at once, replaced by the real one when the server answers. */
type Pending = { key: number; text: string; kind: '' | 'image' | 'video' | 'audio' | 'document' | 'product'; url?: string; name?: string; progress: number };
const PART = 3.5 * 1024 * 1024, DIRECT = 4 * 1024 * 1024;
const uid = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));
const nameOf = (c: { name: string; username: string; phone: string }, ar: boolean) => c.name || (c.username ? `@${c.username}` : c.phone) || (ar ? 'رقم مخفي' : 'Hidden number');
const Avatar = ({ id, name }: { id: number; name: string }) => <span className={`wa-avatar c${id % 6}`} aria-hidden="true">{(name.replace(/^[@+\s]+/, '') || '؟').slice(0, 1)}</span>;

export function Chats({ contacts: initial, initialThread, canManage, sending, ar }: { contacts: ContactRow[]; initialThread: Thread | null; canManage: boolean; sending: boolean; ar: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [contacts, setContacts] = useState(initial), [open, setOpen] = useState<number | null>(initialThread?.contact.id ?? null), [data, setData] = useState<Thread | null>(initialThread);
  const [query, setQuery] = useState(''), [waiting, setWaiting] = useState(false), [bell, setBell] = useState(true);
  const { flash, success, fail } = useFlash();
  const current = useRef(open);
  useEffect(() => { const f = requestAnimationFrame(() => setBell(alertsOn())); return () => cancelAnimationFrame(f); }, []);
  const refreshList = useCallback(async () => { const q = new URLSearchParams(); if (query.trim()) q.set('q', query.trim()); if (waiting) q.set('waiting', '1'); const r = await api<{ contacts: ContactRow[] }>(`/api/admin/whatsapp/contacts?${q}`); setContacts(r.contacts); }, [query, waiting]);
  const read = useCallback((id: number) => { if (canManage && !document.hidden) void api(`/api/admin/whatsapp/contacts/${id}`, { method: 'PATCH', json: { read: true } }).then(() => setContacts(list => list.map(c => c.id === id ? { ...c, unread: 0 } : c))).catch(() => {}); }, [canManage]);
  const load = useCallback(async (id: number) => { const t = await api<Thread>(`/api/admin/whatsapp/contacts/${id}`); if (current.current !== id) return; setData(t); if (t.contact.unread > 0) read(id); }, [read]);
  useEffect(() => { const t = setTimeout(() => void refreshList().catch(() => {}), 250); return () => clearTimeout(t); }, [refreshList]);
  useEffect(() => { current.current = open; if (open) void load(open).catch(fail);
    // `fail` is new on every render; only a different chat should reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, load]);
  // The watcher on the page says when something changed. Every 30 seconds it is checked anyway: a tick on an old message, a closing window.
  useEffect(() => {
    const again = () => { void refreshList().catch(() => {}); if (current.current) void load(current.current).catch(() => {}); };
    const slow = setInterval(() => { if (!document.hidden) again(); }, 30000), seen = () => { if (!document.hidden) again(); };
    window.addEventListener(LIVE_EVENT, again); document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(slow); window.removeEventListener(LIVE_EVENT, again); document.removeEventListener('visibilitychange', seen); };
  }, [refreshList, load]);
  const pick = useCallback((id: number | null) => { setOpen(id); setData(d => d && d.contact.id === id ? d : null); window.history.replaceState(null, '', id ? `/admin/whatsapp?chat=${id}` : '/admin/whatsapp'); }, []);
  useEffect(() => { const on = (e: Event) => pick((e as CustomEvent<number>).detail); window.addEventListener(OPEN_EVENT, on); return () => window.removeEventListener(OPEN_EVENT, on); }, [pick]);
  async function toggleBell() {
    const on = !bell; setBell(on); setAlerts(on);
    if (!on) return;
    chime();
    const allowed = 'Notification' in window ? await Notification.requestPermission().catch(() => 'denied') : 'none';
    success(allowed === 'granted' ? tt('Alerts are on: sound and a notification.', 'اشتغل التنبيه: صوت وإشعار.') : tt('Sound is on. This browser does not allow notifications.', 'اشتغل الصوت. الإشعار مو مسموح بهذا المتصفح.'));
  }
  return <>{flash}<section className={`wa-chat${open ? ' has-open' : ''}`}>
    <aside className="wa-list">
      <div className="wa-list-tools">
        <div className="wa-list-top"><label className="admin-search wa-search"><Search size={16} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={tt('Name, number or order', 'اسم، رقم، أو رقم الطلب')} aria-label={tt('Search chats', 'بحث بالمحادثات')} /></label>
          <button type="button" className="wa-round" aria-pressed={bell} aria-label={bell ? tt('Turn alerts off', 'طفّي التنبيه') : tt('Turn alerts on', 'شغّل التنبيه')} title={bell ? tt('Alerts are on', 'التنبيه شغّال') : tt('Alerts are off', 'التنبيه مطفي')} onClick={() => void toggleBell()}>{bell ? <Bell size={19} /> : <BellOff size={19} />}</button></div>
        <div className="wa-chips" role="group" aria-label={tt('Show', 'عرض')}><button type="button" aria-pressed={!waiting} onClick={() => setWaiting(false)}>{tt('All', 'الكل')}</button><button type="button" aria-pressed={waiting} onClick={() => setWaiting(true)}>{tt('Unread', 'ما انقرت')}</button></div>
      </div>
      {!contacts.length ? <p className="admin-empty">{query || waiting ? tt('No chat matches.', 'ماكو محادثة مطابقة.') : tt('No customer has written yet.', 'بعد ماكو زبون راسلك.')}</p>
        : <ul>{contacts.map(c => <li key={c.id}><button type="button" className={`${open === c.id ? 'is-open' : ''}${c.unread ? ' is-unread' : ''}`} aria-current={open === c.id ? 'true' : undefined} onClick={() => pick(c.id)}>
          <Avatar id={c.id} name={nameOf(c, ar)} />
          <span className="wa-row"><span className="wa-row-top"><b>{nameOf(c, ar)}</b>{c.at && <time>{dayName(c.at, ar) === tt('Today', 'اليوم') ? clock(c.at, ar) : dayName(c.at, ar)}</time>}</span>
            <span className="wa-row-end"><span className="wa-preview">{c.direction === 'out' ? tt('You: ', 'أنت: ') : ''}{c.preview}</span>{c.unread > 0 && <em>{c.unread}</em>}</span></span>
        </button></li>)}</ul>}
    </aside>
    {open && data ? <Conversation key={data.contact.id} data={data} ar={ar} canManage={canManage} sending={sending} onData={t => { if (current.current === t.contact.id) setData(t); }} onBack={() => pick(null)} /> : <div className="wa-none">{open ? <LoaderCircle size={22} className="spin" /> : <><MessagesSquare size={26} /><p>{tt('Choose a chat to read and reply.', 'اختار محادثة حتى تقرأها وترد.')}</p></>}</div>}
  </section></>;
}

function useCountdown(until: string | null, ar: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const left = until ? new Date(until).getTime() - now : 0;
  if (left <= 0) return null;
  const h = Math.floor(left / 3600e3), m = Math.max(1, Math.floor(left / 60e3));
  const count = (n: number, one: string, two: string, few: string) => n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${one}`;
  return ar ? (h ? count(h, 'ساعة', 'ساعتين', 'ساعات') : count(m, 'دقيقة', 'دقيقتين', 'دقايق')) : (h ? `${h}h` : `${m}m`);
}
function Conversation({ data, ar, canManage, sending, onData, onBack }: { data: Thread; ar: boolean; canManage: boolean; sending: boolean; onData: (t: Thread) => void; onBack: () => void }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const { contact, orders } = data, name = nameOf(contact, ar);
  const [pending, setPending] = useState<Pending[]>([]), [error, setError] = useState(''), [reply, setReply] = useState<MessageRow | null>(null), [actions, setActions] = useState<number | null>(null), [side, setSide] = useState(false), [far, setFar] = useState(false), [dropped, setDropped] = useState<File | null>(null), [over, setOver] = useState(false), [busy, setBusy] = useState(false), [menuUp, setMenuUp] = useState(false);
  // While a message is on its way its own bubble stands for it, so the server's half-sent row is not shown twice.
  const messages = pending.length ? data.messages.filter(m => !(m.kind === 'staff' && ['queued', 'sending'].includes(m.status))) : data.messages;
  const box = useRef<HTMLDivElement>(null), line = useRef<Promise<unknown>>(Promise.resolve()), seq = useRef(0), stick = useRef(true);
  const left = useCountdown(contact.open ? contact.windowUntil : null, ar), count = messages.length + pending.length;
  const down = () => { const el = box.current; if (el) el.scrollTop = el.scrollHeight; };
  // Someone reading older messages is not pulled down by a new one.
  useEffect(() => { if (stick.current) down(); }, [count]);
  useEffect(() => { if (actions !== null) box.current?.querySelector('.wa-menu')?.scrollIntoView({ block: 'nearest' }); }, [actions]);
  useEffect(() => { if (actions === null) return; const away = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.wa-menu,.wa-more')) setActions(null); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') setActions(null); }; document.addEventListener('pointerdown', away); document.addEventListener('keydown', key); return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); }; }, [actions]);

  async function post(init: { json?: unknown; body?: FormData }) {
    try {
      const r = await fetch(`/api/admin/whatsapp/contacts/${contact.id}`, { method: 'POST', ...(init.json !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.json) } : { body: init.body }) });
      const d = await r.json().catch(() => ({}));
      if (d.messages) onData(d);
      if (!r.ok) setError(d.error || (r.status === 413 ? tt('The file is too big.', 'الملف كبير.') : tt('Could not send.', 'ما انرسلت.')));
      return r.ok || !!d.messages;
    } catch { setError(tt('No connection. Nothing was sent.', 'ماكو اتصال. ما انرسل شي.')); return false; }
  }
  /** Shown at once and sent in turn, so typing never waits and the order never changes. */
  function send(o: Outgoing) {
    const key = ++seq.current, f = o.file, kind: Pending['kind'] = o.product ? 'product' : !f ? '' : o.voice || f.type.startsWith('audio/') ? 'audio' : f.type.startsWith('image/') ? 'image' : f.type.startsWith('video/') ? 'video' : 'document';
    const url = f && kind === 'image' ? URL.createObjectURL(f) : undefined, replyTo = o.replyTo?.id;
    setError(''); stick.current = true;
    setPending(p => [...p, { key, text: o.product?.label ?? o.text ?? '', kind, url, name: f?.name, progress: 0 }]);
    const run = async () => {
      if (o.product) await post({ json: { product: o.product, replyTo } });
      else if (f && f.size > DIRECT) {
        const id = uid(), parts = Math.ceil(f.size / PART); let ok = true;
        for (let i = 0; ok && i < parts; i++) {
          ok = await fetch(`/api/admin/whatsapp/uploads/${id}?part=${i}`, { method: 'PUT', body: f.slice(i * PART, (i + 1) * PART), headers: { 'Content-Type': 'application/octet-stream' } }).then(r => r.ok, () => false);
          setPending(p => p.map(x => x.key === key ? { ...x, progress: Math.round(((i + 1) / parts) * 100) } : x));
        }
        if (ok) await post({ json: { upload: { id, parts, name: f.name }, caption: o.text, voice: !!o.voice, replyTo } }); else setError(tt('The file did not upload. Try again.', 'الملف ما انرفع. جرب مرة ثانية.'));
      } else if (f) { const form = new FormData(); form.append('file', f, f.name); if (o.text) form.append('caption', o.text); if (o.voice) form.append('voice', '1'); if (replyTo) form.append('replyTo', String(replyTo)); await post({ body: form }); }
      else await post({ json: { text: o.text, replyTo } });
      setPending(p => p.filter(x => x.key !== key)); if (url) URL.revokeObjectURL(url);
    };
    line.current = line.current.then(run, run);
  }
  async function react(m: MessageRow, emoji: string) { setActions(null); setError(''); await post({ json: { react: { messageId: m.id, emoji: m.reactions?.mine === emoji ? '' : emoji } } }); }
  async function retry(m: MessageRow) { setError(''); try { await api(`/api/admin/whatsapp/messages/${m.id}`, { method: 'POST' }); } catch (e) { setError((e as Error).message); } onData(await api<Thread>(`/api/admin/whatsapp/contacts/${contact.id}`)); }
  async function followUp(id: number) { setBusy(true); setError(''); await post({ json: { followUp: id } }); setBusy(false); }
  async function toggleOut() { await api(`/api/admin/whatsapp/contacts/${contact.id}`, { method: 'PATCH', json: { optedOut: !contact.optedOut } }).catch(() => {}); onData({ ...data, contact: { ...contact, optedOut: !contact.optedOut } }); }
  function jump(id: number) { const el = box.current?.querySelector(`[data-id="${id}"]`); if (!el) return; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('is-found'); setTimeout(() => el.classList.remove('is-found'), 1400); }
  const canWrite = canManage && sending && !!left;
  return <>
    <div className={`wa-thread${over ? ' is-over' : ''}`} onDragOver={e => { if (canWrite && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={e => { if (!canWrite) return; e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) setDropped(f); }}>
      <header><button type="button" className="wa-round wa-back" onClick={onBack} aria-label={tt('Back to chats', 'رجوع للمحادثات')}><ArrowRight size={20} /></button>
        <Avatar id={contact.id} name={name} />
        <div><b>{name}</b><span>{contact.phone ? <a href={`tel:${contact.phone}`} dir="ltr">{contact.phone}</a> : tt('WhatsApp hides this customer’s number', 'واتساب يخفي رقم هذا الزبون')}{left && <small>{tt(`${left} left to reply`, `باقي ${left} للرد`)}</small>}</span></div>
        {contact.optedOut && <span className="admin-badge muted"><Ban size={12} /> {tt('Stopped messages', 'أوقف الرسائل')}</span>}
        <button type="button" className="wa-round wa-side-btn" aria-expanded={side} aria-label={tt('Orders', 'طلباته')} onClick={() => setSide(!side)}><ShoppingBag size={19} />{orders.length > 0 && <em>{orders.length}</em>}</button>
      </header>
      <div className="wa-messages" ref={box} tabIndex={0} aria-label={tt('Messages', 'الرسائل')} onScroll={e => { const el = e.currentTarget, away = el.scrollHeight - el.scrollTop - el.clientHeight; stick.current = away < 80; setFar(away > 300); }} onLoadCapture={() => { if (stick.current) down(); }}>
        {messages.map((m, i) => { const prev = messages[i - 1], day = dayName(m.at, ar), newDay = !prev || dayName(prev.at, ar) !== day; return <div key={m.id} className={`wa-line is-${m.direction}${newDay || prev.direction !== m.direction ? ' is-first' : ''}`}>{newDay && <p className="wa-day">{day}</p>}
          <Bubble m={m} ar={ar} name={name} open={actions === m.id} canWrite={canWrite} canManage={canManage} up={menuUp} onMenu={() => {
            // Above the message when it sits in the lower half, so the menu is never cut off or on top of the text.
            const el = box.current, b = el?.querySelector(`[data-id="${m.id}"]`)?.getBoundingClientRect(), r = el?.getBoundingClientRect();
            setMenuUp(!!b && !!r && b.top - r.top > 240); setActions(actions === m.id ? null : m.id);
          }} onReply={() => { setActions(null); setReply(m); }} onReact={e => void react(m, e)} onRetry={() => void retry(m)} onJump={jump} onClose={() => setActions(null)} /></div>; })}
        {pending.map(p => <div key={p.key} className="wa-line is-out is-first"><article className="wa-bubble is-out is-pending">
          {p.url ? <img src={p.url} alt="" /> : p.kind ? <span className="wa-file"><FileText size={18} /> {p.kind === 'audio' ? tt('Voice note', 'رسالة صوتية') : p.kind === 'product' ? tt('Piece from the shop', 'قطعة من المتجر') : p.name}</span> : null}
          {p.text && <p dir="auto" data-raw>{p.text}</p>}<footer><LoaderCircle size={13} className="spin" /><span>{p.progress ? `${p.progress}%` : tt('Sending', 'جاري الإرسال')}</span></footer></article></div>)}
      </div>
      {far && <button type="button" className="wa-down" aria-label={tt('Newest messages', 'آخر الرسائل')} onClick={() => { stick.current = true; down(); }}><ArrowDown size={19} /></button>}
      {over && <div className="wa-drop">{tt('Drop the file here', 'اترك الملف هنا')}</div>}
      {canManage && <footer>
        {error && <p className="wa-error" role="alert">{error}<button type="button" className="wa-round" aria-label={tt('Close', 'إغلاق')} onClick={() => setError('')}><X size={15} /></button></p>}
        {!sending ? <p className="wa-hint">{tt('Sending is off. Turn it on in Settings to reply.', 'الإرسال متوقف. شغّله من الإعدادات حتى ترد.')}</p>
          : left ? <Composer ar={ar} name={name} orderRef={orders[0]?.reference ?? ''} reply={reply} onCancelReply={() => setReply(null)} onSend={send} dropped={dropped} onDropped={() => setDropped(null)} canManage={canManage} />
          : <div className="wa-closed"><p>{tt('24 hours have passed since the customer’s last message, so WhatsApp only allows an approved message. Once they answer, you can write freely.', 'مرت 24 ساعة على آخر رسالة من الزبون، فواتساب يسمح برسالة موافق عليها بس. من يرد عليها، تكدر تكتبله بحرية.')}</p>
            {orders[0] ? <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" disabled={busy || contact.optedOut} onClick={() => void followUp(orders[0].id)}>{busy ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />} {tt(`Send a follow-up about ${orders[0].reference}`, `ابعث متابعة عن ${orders[0].reference}`)}</button> : null}</div>}
      </footer>}
    </div>
    <aside className={`wa-side${side ? ' is-shown' : ''}`}>
      <h3>{tt('Orders', 'طلباته')}<button type="button" className="wa-round" aria-label={tt('Close', 'إغلاق')} onClick={() => setSide(false)}><X size={18} /></button></h3>
      {!orders.length ? <p className="wa-hint">{tt('No order with this number.', 'ماكو طلب بهذا الرقم.')}</p> : <ul>{orders.map(o => <li key={o.id}><Link href={`/admin/orders/${o.id}`}><span dir="ltr">{o.reference}</span><span className={`wa-order-status is-${o.status}`}>{orderStatusT(o.status as Parameters<typeof orderStatusT>[0], ar ? 'ar' : 'en')}</span></Link>
        {o.items.map((it, i) => <div key={i} className="wa-item">{it.image && <img src={mediaSrc(it.image, 160)} alt="" loading="lazy" />}<span>{it.name}<small>{it.color} ×{it.quantity}</small></span></div>)}
        <p><b>{fmt(o.total)} د.ع</b><small>{dayName(o.at, ar)}</small></p></li>)}</ul>}
      {canManage && <button type="button" className="admin-link" onClick={() => void toggleOut()}><Ban size={13} /> {contact.optedOut ? tt('Allow automatic messages again', 'رجّع الرسائل التلقائية') : tt('Stop automatic messages to them', 'أوقف الرسائل التلقائية عنه')}</button>}
    </aside>
  </>;
}
const LINK = /(https?:\/\/[^\s]+)/g, BOLD = /(\*[^*\n]+\*)/g;
/** Links open, and *stars* make bold, the way WhatsApp shows them. */
const Rich = ({ text }: { text: string }) => <>{text.split(LINK).map((part, i) => /^https?:\/\//.test(part) ? <a key={i} href={part} target="_blank" rel="noreferrer">{part}</a> : part.split(BOLD).map((x, k) => /^\*[^*\n]+\*$/.test(x) ? <strong key={`${i}-${k}`}>{x.slice(1, -1)}</strong> : x))}</>;
type BubbleProps = { m: MessageRow; ar: boolean; name: string; open: boolean; canWrite: boolean; canManage: boolean; onMenu: () => void; up: boolean; onReply: () => void; onReact: (emoji: string) => void; onRetry: () => void; onJump: (id: number) => void; onClose: () => void };
function Bubble({ m, ar, name, open, canWrite, canManage, up, onMenu, onReply, onReact, onRetry, onJump, onClose }: BubbleProps) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const src = `/api/admin/whatsapp/media/${m.id}`, kind = m.media ? m.type : '', [gone, setGone] = useState(false), [all, setAll] = useState(false);
  const who = m.direction === 'in' ? (m.action ? tt('Pressed a button', 'ضغط زر') : '') : m.kind === 'event' ? `${m.sentBy ?? tt('Automatic', 'تلقائي')} · ${eventName(m.event, ar)}` : m.kind === 'auto' ? tt('Automatic reply', 'رد تلقائي') : m.kind === 'phone' ? tt('From the phone app', 'من تطبيق الموبايل') : m.kind === 'campaign' ? tt('Offer', 'عرض') : m.sentBy === 'Store Owner' ? tt('Store owner', 'صاحب المتجر') : m.sentBy;
  const known = !['queued', 'sending', 'failed'].includes(m.status), hearts = [m.reactions?.theirs, m.reactions?.mine].filter(Boolean);
  const canReact = canWrite && m.direction === 'in', canReply = canWrite && known, canCopy = !!m.body, hasFile = !!kind && !gone;
  return <article data-id={m.id} className={`wa-bubble is-${m.direction}${m.status === 'failed' ? ' is-failed' : ''}${kind === 'sticker' ? ' is-bare' : ''}${hearts.length ? ' has-react' : ''}`}>
    {(canReact || canReply || canCopy || hasFile) && <button type="button" className="wa-more" aria-expanded={open} aria-label={tt('Message options', 'خيارات الرسالة')} onClick={onMenu}><ChevronDown size={17} /></button>}
    {open && <div className={`wa-menu${up ? ' is-up' : ''}`}>
      {canReact && <div className={all ? 'is-all' : ''}>{(all ? EMOJI : EMOJI.slice(0, 6)).map(e => <button key={e} type="button" aria-pressed={m.reactions?.mine === e} onClick={() => onReact(e)}>{e}</button>)}{!all && <button type="button" aria-label={tt('More emoji', 'إيموجي أكثر')} onClick={() => setAll(true)}><Plus size={17} /></button>}</div>}
      {canReply && <button type="button" onClick={onReply}><Reply size={16} /> {tt('Reply', 'رد')}</button>}
      {canCopy && <button type="button" onClick={() => { void navigator.clipboard?.writeText(m.body).catch(() => {}); onClose(); }}><Copy size={16} /> {tt('Copy', 'نسخ')}</button>}
      {hasFile && <a href={src} download={m.media?.name || `whatsapp-${m.id}`} onClick={onClose}><Download size={16} /> {tt('Download', 'تنزيل')}</a>}
    </div>}
    {who && <small className="wa-who">{who}</small>}
    {m.quote && <button type="button" className="wa-quote" onClick={() => onJump(m.quote!.id)}><b>{m.quote.direction === 'in' ? name : tt('You', 'أنت')}</b><span dir="auto" data-raw>{m.quote.body || placeholder({ type: m.quote.type, media: null }, ar)}</span></button>}
    {gone ? <p className="wa-hint">{tt('This file is no longer available.', 'الملف ما عاد متوفر عند واتساب.')}</p>
      : kind === 'image' || kind === 'sticker' ? <a href={src} target="_blank" rel="noreferrer"><img src={src} alt={placeholder(m, ar)} loading="lazy" className={kind === 'sticker' ? 'is-sticker' : ''} onError={() => setGone(true)} /></a>
      : kind === 'audio' ? <Voice src={src} seconds={m.media?.seconds} ar={ar} /> : kind === 'video' ? <video controls preload="metadata" playsInline src={src} onError={() => setGone(true)} />
      : kind === 'document' ? <a className="wa-file" href={src} target="_blank" rel="noreferrer"><FileText size={20} /> <span dir="auto">{m.media?.name || placeholder(m, ar)}</span></a> : null}
    {m.product?.image && <img src={mediaSrc(m.product.image, 640)} alt="" loading="lazy" className="is-product" />}
    {m.body ? <p dir="auto" data-raw><Rich text={m.body} /></p> : !m.media && <p className="wa-hint">{placeholder(m, ar)}</p>}
    <footer><time>{clock(m.at, ar)}</time>{m.direction === 'out' && <MessageState status={m.status} ar={ar} title={m.error ?? undefined} />}</footer>
    {m.product?.url && <a className="wa-cta" href={m.product.url} target="_blank" rel="noreferrer"><ExternalLink size={15} /> شوف القطعة</a>}
    {m.status === 'failed' && <div className="wa-failed">{m.error && <small>{m.error}</small>}{canManage && m.kind !== 'campaign' && <button type="button" onClick={onRetry}><RotateCcw size={13} /> {tt('Try again', 'أعد الإرسال')}</button>}</div>}
    {hearts.length > 0 && <span className="wa-hearts">{[...new Set(hearts)].join('')}{hearts.length > 1 && <i>{hearts.length}</i>}</span>}
  </article>;
}
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function Voice({ src, seconds, ar }: { src: string; seconds?: number; ar: boolean }) {
  const el = useRef<HTMLAudioElement>(null), [on, setOn] = useState(false), [at, setAt] = useState(0), [length, setLength] = useState(seconds ?? 0), [rate, setRate] = useState(1), [bad, setBad] = useState(false);
  const tt = (en: string, a: string) => (ar ? a : en);
  if (bad) return <a className="wa-file" href={src} download="voice.ogg"><Download size={18} /> {tt('This browser cannot play it. Download it.', 'المتصفح ما يشغلها. نزّلها.')}</a>;
  return <div className="wa-voice">
    <audio ref={el} src={src} preload="none" onPlay={e => { document.querySelectorAll<HTMLAudioElement>('.wa-voice audio').forEach(a => { if (a !== e.currentTarget) a.pause(); }); setOn(true); }} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); if (el.current) el.current.currentTime = 0; }} onTimeUpdate={e => setAt(e.currentTarget.currentTime)} onLoadedMetadata={e => { const d = e.currentTarget.duration; e.currentTarget.playbackRate = rate; if (Number.isFinite(d) && d > 0) setLength(d); }} onError={() => setBad(true)} />
    <button type="button" aria-label={on ? tt('Pause', 'إيقاف') : tt('Play voice note', 'شغّل الرسالة الصوتية')} onClick={() => { const a = el.current!; if (on) a.pause(); else void a.play().catch(() => {}); }}>{on ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
    <span dir="ltr"><input type="range" min={0} max={Math.max(length, 0.1)} step={0.1} value={Math.min(at, length || 0.1)} style={{ '--p': `${length ? (Math.min(at, length) / length) * 100 : 0}%` } as React.CSSProperties} aria-label={tt('Position', 'موضع التشغيل')} onChange={e => { const a = el.current!; a.currentTime = Number(e.target.value); setAt(Number(e.target.value)); }} /><small>{length || at ? mmss(on || at ? at : length) : tt('Voice', 'صوت')}</small></span>
    <button type="button" className="wa-rate" aria-label={tt('Speed', 'السرعة')} onClick={() => { const r = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; setRate(r); if (el.current) el.current.playbackRate = r; }}>{rate}×</button>
  </div>;
}
