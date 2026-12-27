'use client';
import { useState } from 'react';
import { BellRing, CheckCircle2, LoaderCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLanguage } from './language-provider';
import { Modal, ModalHeading } from './modal';

const SAVED = 'ur-alert-contact';
type Contact = { name: string; phone: string };
function savedContact(): Contact { try { const c = JSON.parse(localStorage.getItem(SAVED) || '{}'); return { name: typeof c.name === 'string' ? c.name : '', phone: typeof c.phone === 'string' ? c.phone : '' }; } catch { return { name: '', phone: '' }; } }

/** "Tell me when it's back" on a sold-out colour: asks for a name and phone in a small window. */
export function StockAlertButton({ variantId, product, variant, className }: { variantId: number; product: string; variant: string; className: string }) {
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={className} aria-haspopup="dialog" onClick={() => setOpen(true)}><BellRing size={17} strokeWidth={1.8} aria-hidden="true" /> {language === 'ar' ? 'خبرني من يتوفر' : 'Tell me when it’s back'}</button>
    {/* In a portal: product cards are moved by animations, which would trap a fixed window inside the card. */}
    {open && createPortal(<AlertWindow variantId={variantId} product={product} variant={variant} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

function AlertWindow({ variantId, product, variant, onClose }: { variantId: number; product: string; variant: string; onClose: () => void }) {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const tt = (en: string, a: string) => ar ? a : en;
  const [form, setForm] = useState(() => ({ ...savedContact(), website: '' }));
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (state === 'sending') return;
    setError(''); setState('sending');
    try {
      const r = await fetch('/api/stock-alerts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ variantId, language, ...form }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || '');
      try { localStorage.setItem(SAVED, JSON.stringify({ name: form.name, phone: form.phone })); } catch { /* storage blocked */ }
      setState('done');
    } catch (e) { setError((e instanceof Error && !(e instanceof TypeError) && e.message) || tt('Could not send. Check your connection and try again.', 'ما وصل الطلب. تأكد من النت وحاول مرة ثانية.')); setState('idle'); }
  }
  const title = tt('Tell me when it’s back', 'خبرني من يتوفر');
  return <Modal title={title} className="stock-alert-overlay" onClose={onClose}>
    <ModalHeading title={title} onClose={onClose} />
    <div className="stock-alert-body" dir={ar ? 'rtl' : 'ltr'}>
      <p className="stock-alert-piece"><b>{product}</b><span>{variant}</span></p>
      {state === 'done' ? <div className="stock-alert-done" role="status"><CheckCircle2 size={34} strokeWidth={1.6} /><b>{tt('Your request is saved', 'انحفظ طلبك')}</b><p>{tt('We’ll message you as soon as it’s back.', 'أول ما تتوفر القطعة نراسلك على رقمك.')}</p><button type="button" className="button button-orange" onClick={onClose}>{tt('Done', 'تمام')}</button></div>
        : <form onSubmit={e => void submit(e)} noValidate>
          <label htmlFor="sa-name">{tt('Name', 'الاسم')}</label>
          <input id="sa-name" data-autofocus autoComplete="name" maxLength={60} value={form.name} onChange={e => { setError(''); setForm({ ...form, name: e.target.value }); }} />
          <label htmlFor="sa-phone">{tt('Mobile (WhatsApp)', 'رقم الموبايل (واتساب)')}</label>
          <input id="sa-phone" dir="ltr" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder="07XX XXX XXXX" value={form.phone} onChange={e => { setError(''); setForm({ ...form, phone: e.target.value }); }} />
          <input className="reviews-hp" tabIndex={-1} autoComplete="off" value={form.website} onChange={e => setForm({ ...form, website: e.target.value })} aria-hidden="true" />
          {error && <p className="stock-alert-error" role="alert">{error}</p>}
          <button type="submit" className="button button-orange" disabled={state === 'sending'}>{state === 'sending' && <LoaderCircle size={17} className="spin" />} {tt('Tell me', 'خبرني')}</button>
          <small>{tt('We use your number only to tell you about this piece.', 'نستخدم رقمك بس حتى نخبرك عن هالقطعة.')}</small>
        </form>}
    </div>
  </Modal>;
}
