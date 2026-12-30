'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, FileText, LoaderCircle, Mic, Paperclip, Pencil, Plus, Search, Send, ShoppingBag, Smile, Trash2, X, Zap, Images } from 'lucide-react';
import { mediaSrc } from '@/lib/types';
import { fillReply, type QuickReply } from '@/lib/whatsapp/reply-text';
import type { MessageRow } from '@/lib/whatsapp/data';
import { api, Modal } from './ui';
import { fmt } from './dash-ui';
import { placeholder } from './whatsapp-ui';

export type Outgoing = { text?: string; file?: File; voice?: boolean; seconds?: number; product?: { productId: string; variantId: number; label: string }; replyTo?: MessageRow | null };
export const EMOJI = ['👍', '❤️', '😂', '😍', '🙏', '👌', '🌹', '🔥', '😊', '😁', '😅', '😉', '🥰', '😘', '😎', '🤩', '🤔', '😮', '😢', '😭', '😡', '🙈', '💪', '👏', '🤝', '✌️', '👋', '💯', '✅', '❌', '⭐', '🎉', '🎁', '💐', '☕', '📦', '🚚', '📍', '📞', '💰', '👜', '👛', '💼', '⌚', '🤎', '🖤', '💙', '💚'];
const RECORD = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function Composer({ ar, name, orderRef, reply, onCancelReply, onSend, dropped, onDropped, canManage }: { ar: boolean; name: string; orderRef: string; reply: MessageRow | null; onCancelReply: () => void; onSend: (o: Outgoing) => void; dropped: File | null; onDropped: () => void; canManage: boolean }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [text, setText] = useState(''), [picked, setPicked] = useState<File | null>(null), [menu, setMenu] = useState<'' | 'emoji' | 'attach' | 'replies'>(''), [modal, setModal] = useState<'' | 'replies' | 'products'>(''), [error, setError] = useState('');
  const [replies, setReplies] = useState<QuickReply[] | null>(null);
  const area = useRef<HTMLTextAreaElement>(null), photo = useRef<HTMLInputElement>(null), doc = useRef<HTMLInputElement>(null), root = useRef<HTMLDivElement>(null);
  const file = picked ?? dropped, slash = /^\/(\S*)$/.exec(text)?.[1];
  const thumb = useMemo(() => file && /^(image|video)\//.test(file.type) ? URL.createObjectURL(file) : '', [file]);
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);
  useEffect(() => { if (reply) area.current?.focus(); }, [reply]);
  const wantReplies = menu === 'replies' || slash !== undefined;
  useEffect(() => { if (wantReplies && !replies) void api<{ replies: QuickReply[] }>('/api/admin/whatsapp/replies').then(r => setReplies(r.replies)).catch(() => setReplies([])); }, [wantReplies, replies]);
  useEffect(() => {
    if (!menu) return;
    const away = (e: Event) => { if (!root.current?.contains(e.target as Node)) setMenu(''); }, key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(''); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [menu]);
  const shown = (replies ?? []).filter(r => !slash || r.title.includes(slash) || r.text.includes(slash));
  const use = (r: QuickReply) => { setText(fillReply(r.text, { name: name.split(/\s+/)[0], order: orderRef })); setMenu(''); requestAnimationFrame(() => area.current?.focus()); };
  const clearFile = () => { setPicked(null); onDropped(); };
  function choose(f: File | null | undefined) { if (!f) return; setMenu(''); setError(''); if (f.size > 16 * 1024 * 1024) { setError(tt('The file is over 16 MB, WhatsApp’s limit.', 'الملف أكبر من 16 ميغا، وهذا حد واتساب.')); return; } setPicked(f); }
  function send() {
    if (file) { if (file.size > 16 * 1024 * 1024) { setError(tt('The file is over 16 MB, WhatsApp’s limit.', 'الملف أكبر من 16 ميغا، وهذا حد واتساب.')); return; } onSend({ file, text: text.trim(), replyTo: reply }); clearFile(); } else if (text.trim()) onSend({ text: text.trim(), replyTo: reply }); else return;
    setText(''); setMenu(''); setError(''); onCancelReply();
  }
  function insert(emoji: string) { const el = area.current, at = el?.selectionStart ?? text.length, to = el?.selectionEnd ?? at; setText(text.slice(0, at) + emoji + text.slice(to)); requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(at + emoji.length, at + emoji.length); }); }

  // ---------- voice ----------
  const [rec, setRec] = useState<{ since: number; now: number } | null>(null);
  const recorder = useRef<MediaRecorder | null>(null), keep = useRef(false), started = useRef(0), sendRef = useRef(onSend);
  useEffect(() => { sendRef.current = onSend; });
  useEffect(() => { if (!rec) return; const t = setInterval(() => setRec(r => r && { ...r, now: Date.now() }), 250); return () => clearInterval(t); }, [rec]);
  useEffect(() => () => { keep.current = false; if (recorder.current?.state === 'recording') recorder.current.stop(); }, []);
  async function record() {
    setError(''); setMenu('');
    const type = typeof MediaRecorder === 'undefined' ? undefined : RECORD.find(t => MediaRecorder.isTypeSupported(t));
    if (!type || !navigator.mediaDevices) { setError(tt('This browser cannot record.', 'هذا المتصفح ما يسجل صوت. حدثه أو استخدم كروم.')); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }); }
    catch { setError(tt('Allow the microphone for this site, then try again.', 'اسمح للموقع يستخدم المايك من إعدادات المتصفح، وجرب مرة ثانية.')); return; }
    const r = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 24000 }), parts: Blob[] = [], replyTo = reply;
    r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    r.onstop = () => {
      stream.getTracks().forEach(t => t.stop()); recorder.current = null; setRec(null);
      const seconds = (Date.now() - started.current) / 1000;
      if (!keep.current) return;
      if (seconds < 1) { setError(tt('Too short. Record for at least a second.', 'التسجيل قصير. سجّل ثانية على الأقل.')); return; }
      sendRef.current({ file: new File(parts, type.includes('mp4') ? 'voice.m4a' : 'voice.webm', { type: type.split(';')[0] }), voice: true, seconds: Math.round(seconds), replyTo });
      onCancelReply();
    };
    recorder.current = r; keep.current = false; started.current = Date.now(); r.start(1000); setRec({ since: Date.now(), now: Date.now() });
  }
  const finish = (ok: boolean) => { keep.current = ok; if (recorder.current?.state === 'recording') recorder.current.stop(); };
  const seconds = rec ? (rec.now - rec.since) / 1000 : 0;
  useEffect(() => { if (seconds >= 600) { keep.current = true; recorder.current?.stop(); } }, [seconds]);

  return <div className="wa-composer" ref={root}>
    {error && <p className="wa-error" role="alert">{error}</p>}
    {reply && <div className="wa-replybar"><div><b>{reply.direction === 'in' ? name : tt('You', 'أنت')}</b><span dir="auto" data-raw>{reply.body || placeholder(reply, ar)}</span></div><button type="button" className="wa-round" aria-label={tt('Cancel reply', 'إلغاء الرد')} onClick={onCancelReply}><X size={17} /></button></div>}
    {file && <div className="wa-attach">{thumb && file.type.startsWith('image/') ? <img src={thumb} alt="" /> : thumb ? <video src={thumb} muted playsInline /> : <span className="wa-attach-icon"><FileText size={22} /></span>}<span><b dir="auto">{file.name}</b><small>{(file.size / 1048576).toFixed(1)} MB</small></span><button type="button" className="wa-round" aria-label={tt('Remove file', 'شيل الملف')} onClick={clearFile}><X size={17} /></button></div>}
    {(menu === 'replies' || slash !== undefined) && <div className="wa-pop wa-replies" role="listbox" aria-label={tt('Quick replies', 'ردود جاهزة')}>
      {replies === null ? <LoaderCircle size={18} className="spin" /> : !shown.length ? <p className="wa-hint">{replies.length ? tt('No reply matches.', 'ماكو رد مطابق.') : tt('No quick replies yet.', 'بعد ما ضفت ردود جاهزة.')}</p> : shown.map(r => <button key={r.id} type="button" role="option" aria-selected={false} onClick={() => use(r)}><b>{r.title}</b><span dir="auto" data-raw>{r.text}</span></button>)}
      {canManage && <button type="button" className="wa-pop-manage" onClick={() => { setMenu(''); setText(slash !== undefined ? '' : text); setModal('replies'); }}><Pencil size={14} /> {tt('Add or edit replies', 'ضيف أو عدّل الردود')}</button>}
    </div>}
    {menu === 'emoji' && <div className="wa-pop wa-emoji" aria-label={tt('Emoji', 'إيموجي')}>{EMOJI.map(e => <button key={e} type="button" onClick={() => insert(e)}>{e}</button>)}</div>}
    {menu === 'attach' && <div className="wa-pop wa-attach-menu">
      <button type="button" onClick={() => photo.current?.click()}><Images size={18} /> {tt('Photo or video', 'صورة أو فيديو')}</button>
      <button type="button" onClick={() => doc.current?.click()}><FileText size={18} /> {tt('File', 'ملف')}</button>
      <button type="button" onClick={() => { setMenu(''); setModal('products'); }}><ShoppingBag size={18} /> {tt('Piece from the shop', 'قطعة من المتجر')}</button>
    </div>}
    <input ref={photo} type="file" accept="image/*,video/*" hidden onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />
    <input ref={doc} type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,audio/*" hidden onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />
    {rec ? <div className="wa-bar is-rec"><button type="button" className="wa-round is-bad" aria-label={tt('Delete recording', 'احذف التسجيل')} onClick={() => finish(false)}><Trash2 size={19} /></button><p role="timer"><i aria-hidden="true" />{mmss(seconds)}<span>{tt('Recording…', 'جاري التسجيل…')}</span></p><button type="button" className="wa-send" aria-label={tt('Send voice note', 'ابعث البصمة')} onClick={() => finish(true)}><Send size={19} /></button></div>
      : <div className="wa-bar">
        <div className="wa-field">
          <button type="button" className="wa-round" aria-label={tt('Emoji', 'إيموجي')} aria-expanded={menu === 'emoji'} onClick={() => setMenu(menu === 'emoji' ? '' : 'emoji')}><Smile size={21} /></button>
          <textarea ref={area} rows={1} value={text} maxLength={4000} dir="auto" onChange={e => setText(e.target.value)} onPaste={e => { const f = [...e.clipboardData.files][0]; if (f) { e.preventDefault(); choose(f); } }} onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer:fine)').matches) { e.preventDefault(); if (slash !== undefined) { if (shown[0]) use(shown[0]); } else send(); }
          }} placeholder={file ? tt('Add a caption', 'ضيف كلام مع الملف') : tt('Message', 'اكتب رسالة')} aria-label={tt('Message', 'الرسالة')} />
          <button type="button" className="wa-round" aria-label={tt('Quick replies', 'ردود جاهزة')} title={tt('Quick replies (type /)', 'ردود جاهزة (اكتب /)')} aria-expanded={menu === 'replies'} onClick={() => setMenu(menu === 'replies' ? '' : 'replies')}><Zap size={20} /></button>
          <button type="button" className="wa-round" aria-label={tt('Attach', 'إرفاق')} aria-expanded={menu === 'attach'} onClick={() => setMenu(menu === 'attach' ? '' : 'attach')}><Paperclip size={20} /></button>
        </div>
        {text.trim() || file ? <button type="button" className="wa-send" aria-label={tt('Send', 'إرسال')} onClick={send}><Send size={19} /></button> : <button type="button" className="wa-send" aria-label={tt('Record a voice note', 'سجّل بصمة')} onClick={() => void record()}><Mic size={20} /></button>}
      </div>}
    {modal === 'replies' && <RepliesModal ar={ar} onClose={() => setModal('')} onSaved={setReplies} />}
    {modal === 'products' && <ProductsModal ar={ar} onClose={() => setModal('')} onPick={p => { setModal(''); onSend({ product: p, replyTo: reply }); onCancelReply(); }} />}
  </div>;
}

function RepliesModal({ ar, onClose, onSaved }: { ar: boolean; onClose: () => void; onSaved: (r: QuickReply[]) => void }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [list, setList] = useState<QuickReply[] | null>(null), [suggested, setSuggested] = useState<QuickReply[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { void api<{ replies: QuickReply[]; suggested: QuickReply[] }>('/api/admin/whatsapp/replies?suggest').then(r => { setList(r.replies); setSuggested(r.suggested); }).catch(e => setError(e.message)); }, []);
  const set = (i: number, patch: Partial<QuickReply>) => setList(l => l!.map((r, k) => k === i ? { ...r, ...patch } : r)), move = (i: number, by: number) => setList(l => { const n = [...l!], [x] = n.splice(i, 1); n.splice(i + by, 0, x); return n; });
  const offer = suggested.filter(s => !list?.some(r => r.id === s.id));
  async function save() {
    if (list!.some(r => !r.title.trim() || !r.text.trim())) { setError(tt('Every reply needs a name and a text.', 'كل رد يحتاج اسم ونص. كمّله أو احذفه.')); return; }
    setBusy(true); setError('');
    try { const r = await api<{ replies: QuickReply[] }>('/api/admin/whatsapp/replies', { method: 'PUT', json: { replies: list } }); onSaved(r.replies); onClose(); } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <Modal title={tt('Quick replies', 'الردود الجاهزة')} onClose={onClose}><div className="wa-manager">
    <p className="wa-hint">{tt('{الاسم} becomes the customer’s first name and {رقم_الطلب} their last order.', 'اكتب {الاسم} حتى ينكتب اسم الزبون، و{رقم_الطلب} حتى ينكتب رقم آخر طلب إله.')}</p>
    {!list ? !error && <LoaderCircle size={20} className="spin" /> : list.map((r, i) => <div key={r.id} className="wa-manager-row">
      <div><input value={r.title} maxLength={40} onChange={e => set(i, { title: e.target.value })} placeholder={tt('Name', 'اسم الرد')} aria-label={tt('Name', 'اسم الرد')} /><button type="button" className="wa-round" disabled={!i} aria-label={tt('Move up', 'صعّده')} onClick={() => move(i, -1)}><ArrowUp size={16} /></button><button type="button" className="wa-round" disabled={i === list.length - 1} aria-label={tt('Move down', 'نزّله')} onClick={() => move(i, 1)}><ArrowDown size={16} /></button><button type="button" className="wa-round is-bad" aria-label={tt('Delete', 'حذف')} onClick={() => setList(list.filter((_, k) => k !== i))}><Trash2 size={16} /></button></div>
      <textarea rows={3} value={r.text} maxLength={1000} dir="auto" onChange={e => set(i, { text: e.target.value })} placeholder={tt('Text', 'نص الرد')} aria-label={tt('Text', 'نص الرد')} />
    </div>)}
    {list && offer.length > 0 && <div className="wa-offer"><b>{tt('From your shop’s settings', 'اقتراحات من معلومات متجرك')}</b>{offer.map(s => <button key={s.id} type="button" onClick={() => setList([...list, s])}><Plus size={15} /><span><b>{s.title}</b><span dir="auto" data-raw>{s.text}</span></span></button>)}</div>}
    {error && <p className="wa-error" role="alert">{error}</p>}
    {list && <div className="wa-manager-end"><button type="button" className="admin-btn admin-btn-ghost" onClick={() => setList([...list, { id: `r${Date.now().toString(36)}`, title: '', text: '' }])}><Plus size={15} /> {tt('New reply', 'رد جديد')}</button><button type="button" className="admin-btn admin-btn-primary" disabled={busy} onClick={() => void save()}>{busy && <LoaderCircle size={15} className="spin" />} {tt('Save', 'حفظ')}</button></div>}
  </div></Modal>;
}

type Piece = { id: string; name: string; colors: { id: number; name: string; hex: string; stock: number; image: string; now: number; before: number }[] };
function ProductsModal({ ar, onClose, onPick }: { ar: boolean; onClose: () => void; onPick: (p: { productId: string; variantId: number; label: string }) => void }) {
  const tt = (en: string, a: string) => (ar ? a : en);
  const [q, setQ] = useState(''), [list, setList] = useState<Piece[] | null>(null), [open, setOpen] = useState(''), [color, setColor] = useState(0), [error, setError] = useState('');
  useEffect(() => { let on = true; const t = setTimeout(() => void api<{ products: Piece[] }>(`/api/admin/whatsapp/products?q=${encodeURIComponent(q)}`).then(r => { if (on) setList(r.products); }).catch(e => on && setError(e.message)), q ? 250 : 0); return () => { on = false; clearTimeout(t); }; }, [q]);
  return <Modal title={tt('Send a piece from the shop', 'ابعث قطعة من المتجر')} onClose={onClose}><div className="wa-pieces">
    <label className="admin-search wa-search"><Search size={16} /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder={tt('Name or colour', 'اسم القطعة أو اللون')} aria-label={tt('Search pieces', 'بحث بالقطع')} /></label>
    {error && <p className="wa-error" role="alert">{error}</p>}
    {!list ? !error && <LoaderCircle size={20} className="spin" /> : !list.length ? <p className="admin-empty">{tt('No piece matches.', 'ماكو قطعة مطابقة.')}</p> : <ul>{list.map(p => {
      const on = open === p.id, c = (on && p.colors.find(x => x.id === color)) || p.colors.find(x => x.stock > 0) || p.colors[0];
      return <li key={p.id} className={on ? 'is-open' : ''}>
        <button type="button" aria-expanded={on} onClick={() => { setOpen(on ? '' : p.id); setColor(c.id); }}><img src={mediaSrc(c.image, 320)} alt="" loading="lazy" /><span><b>{p.name}</b><span>{fmt(c.now)} د.ع{c.before > c.now && <s>{fmt(c.before)}</s>}</span>{p.colors.every(x => x.stock <= 0) && <small className="is-out">{tt('Sold out', 'نافدة')}</small>}</span></button>
        {on && <div className="wa-piece-pick"><div role="radiogroup" aria-label={tt('Colour', 'اللون')}>{p.colors.map(x => <button key={x.id} type="button" role="radio" aria-checked={x.id === c.id} onClick={() => setColor(x.id)}><i style={{ background: x.hex }} />{x.name}{x.stock <= 0 && <small>{tt('sold out', 'نافد')}</small>}</button>)}</div>
          <button type="button" className="admin-btn admin-btn-primary" onClick={() => onPick({ productId: p.id, variantId: c.id, label: p.name })}><Send size={15} /> {tt('Send', 'إرسال')}</button></div>}
      </li>; })}</ul>}
  </div></Modal>;
}
