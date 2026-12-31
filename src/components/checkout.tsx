'use client';
import { groupInt, numberFormat } from '@/lib/number-format';
import { track } from '@/lib/track';
import Link from '@/components/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { UserRound, ArrowLeft, ArrowRight, Banknote, Check, CreditCard, CheckCircle2, ChevronDown, LoaderCircle, LockKeyhole, MapPin, MessageCircle, Minus, Package, PhoneCall, Plus, ShieldCheck, ShoppingBag, Smartphone, Tag, Trash2, Truck, X } from 'lucide-react';
import { useStore } from './store-provider';
import { mediaSrc } from '@/lib/types';
import { useLanguage } from './language-provider';
import { storeT } from '@/lib/i18n-store';
import { iraqPhonePattern, normalizeIraqPhone } from '@/lib/iraq';
import { APPEND_KEY, MY_PHONE_KEY } from '@/lib/my-orders-keys';

type Zone = { code: string; nameEn: string; nameAr: string; rate: number; minDays: number; maxDays: number };
type Config = { whatsappOffers?: boolean; whatsappUpdates?: boolean; gateway?: { enabled: boolean; provider: 'zaincash' | 'fib' | 'alqaseh' }; zones: Zone[]; settings: { logoUrl?: string; exchangeRate: number; freeShippingThreshold: number; codFee: number; codEnabled: boolean; checkoutNote: string; supportPhone: string; whatsapp?: string | number } };
type Coupon = { code: string; discount: number; freeShipping: boolean; description: string };
type PlacedOrder = { reference: string; total: number; phone: string; governorate: string; eta: string; shipping: number; zone?: Zone; payment?: 'cod' | 'electronic'; link?: string; appended?: boolean; addedValue?: number; paid?: number };
type OpenOrder = { reference: string; createdAt: string; total: number; governorateAr: string; governorate: string; items: { quantity: number }[] };
type Field = 'name' | 'phone' | 'altPhone' | 'governorate' | 'city';
type Saved = { name?: string; phone?: string; altPhone?: string; email?: string; governorate?: string; city?: string; address?: string; landmark?: string };

const SAVED_KEY = 'checkout-details-v1';

/** Expected delivery window as calendar dates, counting working days (Friday off). */
function deliveryWindow(zone: Zone, language: string) {
  const add = (days: number) => {
    const date = new Date();
    let left = days;
    while (left > 0) { date.setDate(date.getDate() + 1); if (date.getDay() !== 5) left--; }
    return date;
  };
  const fmt = (date: Date) => date.toLocaleDateString(language === 'ar' ? 'ar-IQ' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const from = add(zone.minDays), to = add(zone.maxDays);
  return zone.minDays === zone.maxDays ? fmt(from) : `${fmt(from)} – ${fmt(to)}`;
}

/** Card scheme marks shown next to electronic payment. */
function VisaMark() {
  return <svg className="cs-card-mark" viewBox="0 0 48 30" role="img" aria-label="Visa"><rect width="48" height="30" rx="5" fill="#fff" stroke="#e3e0da" /><text x="24" y="20" textAnchor="middle" fontFamily="Arial Black, Arial, sans-serif" fontWeight="900" fontStyle="italic" fontSize="13" fill="#1a1f71" letterSpacing="-0.4">VISA</text></svg>;
}
function MastercardMark() {
  return <svg className="cs-card-mark" viewBox="0 0 48 30" role="img" aria-label="Mastercard"><rect width="48" height="30" rx="5" fill="#fff" stroke="#e3e0da" /><circle cx="19.5" cy="15" r="8" fill="#eb001b" /><circle cx="28.5" cy="15" r="8" fill="#f79e1b" /><path d="M24 8.4a8 8 0 0 1 0 13.2a8 8 0 0 1 0-13.2z" fill="#ff5f00" /></svg>;
}

function readSaved(): Saved {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') as Saved; } catch { return {}; }
}

export function Checkout({ initialConfig = null }: { initialConfig?: Config | null } = {}) {
  const { cart, loaded, busy, refreshCart, setCartOpen, updateQuantity } = useStore();
  const { language } = useLanguage();
  const ar = language === 'ar';
  const iqd = (value: number) => ar ? `${groupInt(value)} د.ع` : numberFormat('en-IQ', { style: 'currency', currency: 'IQD', maximumFractionDigits: 0 }).format(value);
  const t = (label: string) => storeT(label, language);
  const [config, setConfig] = useState<Config | null>(initialConfig);
  const [governorate, setGovernorate] = useState('');
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [couponError, setCouponError] = useState('');
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  // What is wrong with each field, written under it (the browser's own bubbles follow the phone's language and vanish).
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [altOpen, setAltOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [order, setOrder] = useState<PlacedOrder | null>(null);
  // An order of this phone that has not shipped yet: the bag can join it with no second delivery fee.
  const [openOrder, setOpenOrder] = useState<OpenOrder | null>(null);
  const [appendTo, setAppendTo] = useState('');
  const lookedUp = useRef('');
  async function lookupOpen(raw: string) {
    const phone = normalizeIraqPhone(raw);
    if (!iraqPhonePattern.test(phone) || lookedUp.current === phone) return;
    lookedUp.current = phone;
    try {
      const response = await fetch('/api/my-orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
      const data = await response.json() as { orders?: (OpenOrder & { canAdd: boolean })[] };
      if (lookedUp.current !== phone) return;
      const open = data.orders?.find(o => o.canAdd) ?? null;
      setOpenOrder(open);
      let wanted = ''; try { wanted = localStorage.getItem(APPEND_KEY) || ''; } catch { /* storage unavailable */ }
      setAppendTo(open && wanted === open.reference ? open.reference : '');
    } catch { /* lookup is optional */ }
  }
  const appending = !!openOrder && appendTo === openOrder.reference;
  // InitiateCheckout / begin_checkout once, when the bag has loaded with items.
  const checkoutTracked = useRef(false);
  useEffect(() => {
    if (checkoutTracked.current || !cart.length) return;
    checkoutTracked.current = true;
    track.beginCheckout(cart.map(i => ({ id: i.productId, name: i.name, variant: i.color, price: i.salePriceIqd, quantity: i.quantity })));
  }, [cart]);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => { if (initialConfig) return; fetch('/api/checkout').then(r => r.json()).then(setConfig).catch(() => setError(ar ? 'تعذر تحميل صفحة إتمام الطلب. حدّث الصفحة.' : 'Checkout could not be loaded. Please refresh.')); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- load once
  // Returning customers: fill in the details they used last time (kept only in their browser).
  useEffect(() => {
    if (!config) return;
    const frame = requestAnimationFrame(() => {
      const form = formRef.current; if (!form) return;
      const saved = readSaved();
      for (const [key, value] of Object.entries(saved)) {
        const field = form.elements.namedItem(key) as HTMLInputElement | null;
        if (field && value && !field.value && key !== 'governorate') field.value = value;
      }
      if (saved.altPhone) setAltOpen(true);
      if (saved.governorate && config.zones.some(z => z.code === saved.governorate)) setGovernorate(current => current || saved.governorate!);
      let phone = saved.phone || ''; try { phone = phone || localStorage.getItem(MY_PHONE_KEY) || ''; } catch { /* storage unavailable */ }
      if (phone) { const field = form.elements.namedItem('phone') as HTMLInputElement | null; if (field && !field.value) field.value = phone; void lookupOpen(field?.value || phone); }
    });
    return () => cancelAnimationFrame(frame);
  }, [config, cart.length]);

  const lines = useMemo(() => cart.map(item => ({ ...item, unit: item.salePriceIqd, label: ar ? (item.nameAr || item.name) : item.name, colorLabel: ar ? (item.colorAr || item.color) : item.color })), [cart, ar]);
  const units = lines.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = lines.reduce((sum, item) => sum + item.unit * item.quantity, 0);
  const zone = config?.zones.find(item => item.code === governorate);
  const threshold = config?.settings.freeShippingThreshold ?? 0;
  const freeByThreshold = threshold > 0 && subtotal >= threshold;
  const freeShipping = freeByThreshold || Boolean(coupon?.freeShipping);
  // Before a governorate is chosen the fee is still known when every governorate costs the same.
  const cheapestZone = config?.zones.length ? Math.min(...config.zones.map(z => z.rate)) : 0;
  const sameRate = !!config?.zones.length && config.zones.every(z => z.rate === cheapestZone);
  const rate = zone?.rate ?? cheapestZone;
  const shippingKnown = appending || freeShipping || !!zone || sameRate;
  const shipping = appending || freeShipping ? 0 : rate;
  const discount = coupon && !appending ? Math.min(coupon.discount, subtotal) : 0;
  const [payment, setPayment] = useState<'cod' | 'electronic'>('cod');
  const isCard = !!config?.gateway?.enabled && config.gateway.provider === 'alqaseh';
  // Electronic payment with the gateway on: the button takes the shopper to the payment page.
  const payOnline = !appending && payment === 'electronic' && !!config?.gateway?.enabled;
  const codFee = !appending && payment === 'cod' ? (config?.settings.codFee ?? 0) : 0;
  const total = Math.max(0, subtotal - discount) + shipping + codFee;
  const promoSavings = cart.reduce((sum, item) => sum + Math.max(0, (item.originalPriceIqd ?? item.salePriceIqd) - item.salePriceIqd) * item.quantity, 0);
  const savings = discount + promoSavings;
  const toFree = loaded && !appending && !freeShipping ? Math.max(0, threshold - subtotal) : 0;
  const whatsapp = String(config?.settings.whatsapp ?? '').replace(/\D/g, '');

  async function applyCoupon(code = couponInput) {
    setCheckingCoupon(true); setCouponError('');
    try { const response = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, subtotal }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error); couponFor.current = subtotal; setCoupon(data); }
    catch (err) { setCoupon(null); setCouponError(err instanceof Error ? err.message : (ar ? 'تعذر تطبيق القسيمة.' : 'Coupon could not be applied.')); }
    finally { setCheckingCoupon(false); }
  }
  // The quantity can change on this page: a coupon is checked again for the new amount.
  const couponFor = useRef(0);
  useEffect(() => {
    if (!coupon || busy || !subtotal || couponFor.current === subtotal) return;
    couponFor.current = subtotal;
    const timer = setTimeout(() => void applyCoupon(coupon.code), 0);
    return () => clearTimeout(timer);
  }, [subtotal, busy, coupon]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the amount changes

  function problem(field: Field, raw: string) {
    const value = raw.trim();
    const badPhone = ar ? 'رقم الموبايل لازم يبدأ بـ 07 ويتكون من 11 رقم، مثل 07701234567' : 'Use an Iraqi mobile number: 11 digits starting with 07, e.g. 07701234567';
    if (field === 'name') return value.length >= 2 ? '' : (ar ? 'اكتب اسمك الكامل' : 'Enter your full name');
    if (field === 'phone') return !value ? (ar ? 'اكتب رقم موبايلك حتى نتصل بيك' : 'Enter your mobile number') : iraqPhonePattern.test(normalizeIraqPhone(value)) ? '' : badPhone;
    if (field === 'altPhone') return !value || iraqPhonePattern.test(normalizeIraqPhone(value)) ? '' : badPhone;
    if (field === 'governorate') return value ? '' : (ar ? 'اختر محافظتك' : 'Choose your governorate');
    return value.length >= 2 ? '' : (ar ? 'اكتب منطقتك' : 'Enter your area');
  }
  const mark = (field: Field, message: string) => setErrors(current => (current[field] ?? '') === message ? current : { ...current, [field]: message });
  /** Error state, and the fixes: a marked field clears as soon as it is right; leaving a filled field checks it. */
  const fieldProps = (field: Field) => ({
    id: field, name: field, 'aria-invalid': Boolean(errors[field]), 'aria-describedby': errors[field] ? `${field}-error` : undefined,
    onInput: (event: React.FormEvent<HTMLInputElement | HTMLSelectElement>) => { if (errors[field] && !problem(field, event.currentTarget.value)) mark(field, ''); },
    onBlur: (event: React.FocusEvent<HTMLInputElement | HTMLSelectElement>) => { if (event.target.value.trim()) mark(field, problem(field, event.target.value)); if (field === 'phone') void lookupOpen(event.target.value); },
  });
  const fieldError = (field: Field) => errors[field] ? <small id={`${field}-error`} className="co-error">{errors[field]}</small> : null;
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (submitting || busy) return; setError('');
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as Record<string, string>;
    // Every problem shows at once, and the page goes to the first one.
    const needed: Field[] = appending ? ['name', 'phone', 'altPhone'] : ['name', 'phone', 'altPhone', 'governorate', 'city'];
    const found = Object.fromEntries(needed.map(field => [field, problem(field, data[field] ?? '')])) as Partial<Record<Field, string>>;
    setErrors(found);
    const first = needed.find(field => found[field]);
    if (first) {
      if (first === 'altPhone') setAltOpen(true);
      requestAnimationFrame(() => { const field = form.elements.namedItem(first) as HTMLElement | null; field?.focus({ preventScroll: true }); field?.scrollIntoView({ block: 'center', behavior: 'smooth' }); });
      return;
    }
    data.phone = normalizeIraqPhone(data.phone); data.altPhone = normalizeIraqPhone(data.altPhone || '');
    setSubmitting(true);
    try {
      const response = await fetch('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...data, ...(appending ? { appendTo, payment: 'cod' } : {}), coupon: appending ? '' : coupon?.code ?? '' }) });
      const result = await response.json(); if (!response.ok) throw new Error(result.error);
      try { const { note: _note, payment: _payment, marketing: _marketing, ...keep } = data; void _note; void _payment; void _marketing; if (!appending) localStorage.setItem(SAVED_KEY, JSON.stringify(keep)); localStorage.setItem(MY_PHONE_KEY, data.phone); localStorage.removeItem(APPEND_KEY); } catch { /* storage unavailable */ }
      // Online gateway: go to the payment page (ZainCash directly, FIB via our QR page).
      if (payment === 'electronic' && result.payment?.url) {
        track.purchase(result.order.reference, result.order.total, (result.order.items ?? []).map((i: { productId: string; name: string; color: string; unitPrice: number; quantity: number }) => ({ id: i.productId, name: i.name, variant: i.color, price: i.unitPrice, quantity: i.quantity })), { shipping: result.order.shipping });
        window.location.assign(result.payment.redirectUrl || result.payment.url);
        return;
      }
      if (result.appended) { setOrder({ ...result.order, appended: true }); await refreshCart(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
      setOrder({ ...result.order, zone, payment });
      track.purchase(result.order.reference, result.order.total, (result.order.items ?? []).map((i: { productId: string; name: string; color: string; unitPrice: number; quantity: number }) => ({ id: i.productId, name: i.name, variant: i.color, price: i.unitPrice, quantity: i.quantity })), { shipping: result.order.shipping, coupon: coupon?.code }); await refreshCart(); window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) { setError(err instanceof Error ? err.message : (ar ? 'تحقق من الاتصال وحاول مرة أخرى.' : 'Please check your connection and try again.')); }
    finally { setSubmitting(false); }
  }

  if (order?.appended) return <main className="checkout-page co-page"><section className="co-success">
    <CheckCircle2 size={56} strokeWidth={1.2} aria-hidden="true" />
    <h1>{ar ? 'تمت الإضافة على طلبك' : 'Added to your order'}</h1>
    <p className="co-success-ref">{ar ? 'رقم الطلب' : 'Order number'} <strong>{order.reference}</strong></p>
    <ol className="co-timeline">
      <li className="is-done"><Check size={15} aria-hidden="true" /><div><strong>{ar ? `أضفنا ${iqd(order.addedValue ?? 0)} على الطلب` : `${iqd(order.addedValue ?? 0)} added to the order`}</strong><span>{ar ? 'بدون أجور توصيل إضافية' : 'No extra delivery fee'}</span></div></li>
      <li><Banknote size={15} aria-hidden="true" /><div><strong>{ar ? `مجموع الطلب الآن ${iqd(order.total)}` : `Order total is now ${iqd(order.total)}`}</strong><span>{order.paid ? (ar ? `مدفوع مسبقاً ${iqd(order.paid)} · تدفع ${iqd(Math.max(0, order.total - order.paid))} عند الاستلام` : `${iqd(order.paid)} already paid · ${iqd(Math.max(0, order.total - order.paid))} on delivery`) : (ar ? 'تدفع المبلغ كامل عند الاستلام' : 'Pay the full amount on delivery')}</span></div></li>
      <li><Truck size={15} aria-hidden="true" /><div><strong>{ar ? 'يوصلك ويا نفس الطلب' : 'Arrives with the same order'}</strong><span>{ar ? 'نفس العنوان ونفس موعد التوصيل' : 'Same address and delivery window'}</span></div></li>
    </ol>
    <div className="co-success-actions">
      {order.link && <Link className="co-secondary" href={order.link}><Package size={16} aria-hidden="true" /> {ar ? 'تابع طلبك' : 'Track your order'}</Link>}
      <Link className="co-primary" href="/">{ar ? 'متابعة التسوق' : 'Keep shopping'} {ar ? <ArrowLeft size={17} /> : <ArrowRight size={17} />}</Link>
    </div>
  </section></main>;

  if (order) return <main className="checkout-page co-page"><section className="co-success">
    <CheckCircle2 size={56} strokeWidth={1.2} aria-hidden="true" />
    <h1>{ar ? 'تم استلام طلبك، شكراً لك!' : 'Thank you — your order is in!'}</h1>
    <p className="co-success-ref">{ar ? 'رقم الطلب' : 'Order number'} <strong>{order.reference}</strong></p>
    <ol className="co-timeline">
      <li className="is-done"><Check size={15} aria-hidden="true" /><div><strong>{ar ? 'استلمنا الطلب' : 'Order received'}</strong><span>{ar ? 'الآن' : 'Just now'}</span></div></li>
      <li><PhoneCall size={15} aria-hidden="true" /><div><strong>{ar ? 'نتصل بك للتأكيد' : 'We call to confirm'}</strong><span>{ar ? <>على الرقم <bdi>{order.phone}</bdi> قبل الشحن</> : <>On <bdi>{order.phone}</bdi> before dispatch</>}</span></div></li>
      <li><Truck size={15} aria-hidden="true" /><div><strong>{ar ? 'التوصيل' : 'Delivery'}</strong><span>{order.zone ? `${ar ? order.zone.nameAr : order.zone.nameEn} · ${deliveryWindow(order.zone, language)}` : (ar ? `إلى ${order.governorate}` : `To ${order.governorate} in ${order.eta}`)}</span></div></li>
      <li><Banknote size={15} aria-hidden="true" /><div><strong>{order.payment === 'electronic' ? (ar ? `نرسل لك رابط دفع ${iqd(order.total)}` : `We will send a payment link for ${iqd(order.total)}`) : (ar ? `تدفع ${iqd(order.total)} عند الاستلام` : `Pay ${iqd(order.total)} on delivery`)}</strong><span>{order.shipping === 0 ? (ar ? 'التوصيل مجاني' : 'Delivery is free') : (ar ? `يشمل ${iqd(order.shipping)} أجور التوصيل` : `Includes ${iqd(order.shipping)} delivery`)}</span></div></li>
    </ol>
    <div className="co-success-actions">
      {order.link && <Link className="co-secondary co-track" href={order.link}><Package size={16} aria-hidden="true" /> {ar ? 'تابع طلبك' : 'Track your order'}</Link>}
      {whatsapp && <a className="co-secondary" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(ar ? `مرحباً، بخصوص طلبي رقم ${order.reference}` : `Hi, about my order ${order.reference}`)}`} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> {ar ? 'تابع طلبك على واتساب' : 'Follow up on WhatsApp'}</a>}
      <Link className="co-primary" href="/">{ar ? 'متابعة التسوق' : 'Keep shopping'} {ar ? <ArrowLeft size={17} /> : <ArrowRight size={17} />}</Link>
    </div>
  </section></main>;

  if (!config) return <main className="checkout-page co-page"><div className="co-state"><LoaderCircle className="spin" size={30} /><h3>{ar ? 'جارٍ تجهيز طلبك…' : 'Getting your order ready…'}</h3>{error && <p className="co-error">{error}</p>}</div></main>;
  if (loaded && !cart.length) return <main className="checkout-page co-page"><div className="co-state"><ShoppingBag size={46} strokeWidth={1.1} /><h3>{ar ? 'سلتك فارغة' : 'Your bag is empty'}</h3><p>{ar ? 'ابدأ من الأكثر طلباً عند زبائننا.' : 'Start with what our customers order most.'}</p><Link href="/collection/bestsellers" className="co-primary">{ar ? 'تسوّق الأكثر مبيعاً' : 'Shop bestsellers'} {ar ? <ArrowLeft size={17} /> : <ArrowRight size={17} />}</Link></div></main>;

  const arrow = ar ? <ArrowLeft size={20} aria-hidden="true" /> : <ArrowRight size={20} aria-hidden="true" />;
  // "from" is only shown while the delivery fee still depends on the governorate.
  const from = shippingKnown ? '' : (ar ? 'من ' : 'from ');

  return <main className="checkout-page co-page cs-page">
    <header className="cs-top">
      <button type="button" className="cs-back" aria-label={ar ? 'رجوع للسلة' : 'Back to bag'} onClick={() => setCartOpen(true)}>{ar ? <ArrowRight size={18} /> : <ArrowLeft size={18} />}</button>
      <Link href="/" className="cs-brand" aria-label={ar ? 'أور للجلود' : 'UR Leather'}><img src={config.settings.logoUrl ? mediaSrc(config.settings.logoUrl, 320) : '/images/UR-logo.svg'} alt={ar ? 'أور للجلود' : 'UR Leather'} /></Link>
      <span className="cs-secure"><LockKeyhole size={13} aria-hidden="true" /> {ar ? 'آمن' : 'Secure'}</span>
    </header>

    <div className="co-layout">
      <h1 className="cs-title">{ar ? 'إتمام الطلب' : 'Checkout'}</h1>

      <section className="c1-order" aria-label={ar ? 'ملخص الطلب' : 'Order summary'}>
        <ul className="c1-lines">{!loaded && <li className="cs-skeleton" aria-hidden="true"><span /><div><i /><i /></div></li>}{lines.map(item => {
          const max = Math.min(10, item.stock);
          return <li key={item.id}>
            <img src={mediaSrc(item.image, 320)} alt="" />
            <div className="c1-line">
              <strong>{item.label}</strong>
              <span>{item.bundle ? item.bundle.parts.map(p => `${p.quantity > 1 ? `${p.quantity}× ` : ''}${ar ? p.nameAr || p.name : p.name}`).join(' + ') : `${item.colorLabel}${item.capacity ? ` · ${item.capacity}` : ''}`}</span>
              <b>{iqd(item.unit * item.quantity)}{item.originalPriceIqd && item.originalPriceIqd > item.unit && <s className="price-was">{groupInt(item.originalPriceIqd * item.quantity)}</s>}</b>
              {item.quantity > item.stock && <small className="co-error">{ar ? `المتوفر ${item.stock} فقط، قلّل الكمية` : `Only ${item.stock} available — reduce the quantity`}</small>}
            </div>
            <div className="c1-qty">
              <button type="button" disabled={busy || item.quantity >= max} aria-label={ar ? `زيادة كمية ${item.label}` : `Increase quantity of ${item.label}`} onClick={() => void updateQuantity(item.id, item.quantity + 1)}><Plus size={16} /></button>
              <span aria-live="polite">{item.quantity}</span>
              <button type="button" disabled={busy} aria-label={item.quantity <= 1 ? (ar ? `حذف ${item.label}` : `Remove ${item.label}`) : ar ? `إنقاص كمية ${item.label}` : `Decrease quantity of ${item.label}`} onClick={() => void updateQuantity(item.id, item.quantity - 1)}>{item.quantity <= 1 ? <Trash2 size={15} /> : <Minus size={16} />}</button>
            </div>
          </li>;
        })}</ul>
        <dl className="c1-totals">
          {discount > 0 && <div className="is-saving"><dt><Tag size={20} aria-hidden="true" /> {ar ? 'الخصم' : 'Discount'}</dt><dd>− {iqd(discount)}</dd></div>}
          <div><dt><Truck size={22} aria-hidden="true" /> {ar ? 'التوصيل' : 'Delivery'}</dt><dd>{appending ? <span className="co-free">{ar ? 'ويا طلبك السابق' : 'With your earlier order'}</span> : freeShipping ? <span className="co-free">{ar ? 'مجاني' : 'Free'}</span> : <>{from}{iqd(rate)}</>}</dd></div>
          {codFee > 0 && <div><dt><Banknote size={20} aria-hidden="true" /> {t('Cash handling')}</dt><dd>{iqd(codFee)}</dd></div>}
          <div className="c1-grand"><dt>{appending ? (ar ? 'المبلغ المضاف' : 'Amount added') : (ar ? 'المجموع الكلي' : 'Total')}{!appending && <small>{payment === 'cod' ? (ar ? 'تدفع عند الاستلام' : 'Pay on delivery') : (ar ? 'دفع إلكتروني' : 'Electronic payment')}</small>}</dt><dd>{loaded ? <>{from}{iqd(total)}</> : '…'}</dd></div>
        </dl>
        {(savings > 0 || toFree > 0) && <p className="c1-note">{savings > 0 && <span className="is-good">{ar ? `وفّرت ${iqd(savings)}` : `You save ${iqd(savings)}`}</span>}{toFree > 0 && <span>{ar ? <>باقي <b>{iqd(toFree)}</b> على التوصيل المجاني</> : <><b>{iqd(toFree)}</b> away from free delivery</>}</span>}</p>}
      </section>

      {/* Names, phones and addresses stay out of Clarity recordings. */}
      <form ref={formRef} className="co-form cs-form" onSubmit={submit} noValidate data-clarity-mask="true">
        <h2 className="c1-h"><MapPin size={26} aria-hidden="true" /> {ar ? 'معلومات التوصيل' : 'Delivery details'}</h2>
        <div className="co-field"><label htmlFor="name">{ar ? 'الاسم الكامل' : 'Full name'}</label><div className="c1-input"><UserRound size={20} aria-hidden="true" /><input {...fieldProps('name')} autoComplete="name" maxLength={100} required placeholder={ar ? 'اكتب اسمك الكامل' : 'Your full name'} /></div>{fieldError('name')}</div>
        <div className="co-field"><label htmlFor="phone">{ar ? 'رقم الموبايل' : 'Mobile number'}</label><div className="c1-input"><Smartphone size={20} aria-hidden="true" /><input {...fieldProps('phone')} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="07XX XXX XXXX" maxLength={20} required /></div>{fieldError('phone')}</div>
        {config?.whatsappOffers && <label className="co-offers"><input type="checkbox" name="marketing" /> <span>{ar ? 'أريد عروض أور للجلود على واتساب. رسالة وحدة بالأسبوع كحد أقصى.' : 'Send me UR Leather offers on WhatsApp. One message a week at most.'}</span></label>}
        {openOrder && <div className="cs-append" role="radiogroup" aria-label={ar ? 'عندك طلب ما انشحن' : 'You have an order that has not shipped'}>
          <p className="cs-append-q"><Package size={18} aria-hidden="true" /> <span>{ar ? <>عندك طلب ما انشحن (<bdi>{openOrder.reference}</bdi>)، تريد نضيف هاي المنتجات عليه بدون توصيل؟</> : <>Your order <bdi>{openOrder.reference}</bdi> has not shipped yet. Add these items to it with no delivery fee?</>}</span></p>
          <label className={`cs-option ${appending ? 'is-on' : ''}`}><input type="radio" name="appendChoice" checked={appending} onChange={() => setAppendTo(openOrder.reference)} /><span className="cs-radio" aria-hidden="true" /><div><strong>{ar ? 'أضفها على طلبي' : 'Add to my order'}</strong><span>{ar ? `توصل ويا نفس الطلب إلى ${openOrder.governorateAr || openOrder.governorate} · بدون أجور توصيل` : `Arrives with the same order to ${openOrder.governorate} · no delivery fee`}</span></div></label>
          <label className={`cs-option ${!appending ? 'is-on' : ''}`}><input type="radio" name="appendChoice" checked={!appending} onChange={() => setAppendTo('')} /><span className="cs-radio" aria-hidden="true" /><div><strong>{ar ? 'طلب جديد منفصل' : 'A separate new order'}</strong><span>{ar ? 'لعنوان أو موعد ثاني' : 'For another address or time'}</span></div></label>
        </div>}

        {/* Hidden, not removed, when the bag joins an earlier order: what was typed is still there on switching back. */}
        <fieldset className="cs-step" hidden={appending}>
          <div className="c1-two">
            <div className="co-field"><label htmlFor="governorate">{ar ? 'المحافظة' : 'Governorate'}</label><div className="c1-select"><select {...fieldProps('governorate')} required value={governorate} onChange={event => { setGovernorate(event.target.value); if (event.target.value) mark('governorate', ''); }}><option value="">{ar ? 'اختر' : 'Choose'}</option>{config.zones.map(item => <option key={item.code} value={item.code}>{ar ? item.nameAr : item.nameEn}</option>)}</select><ChevronDown size={18} aria-hidden="true" /></div>{fieldError('governorate')}</div>
            <div className="co-field"><label htmlFor="city">{ar ? 'المنطقة' : 'Area'}</label><input {...fieldProps('city')} autoComplete="address-level2" placeholder={ar ? 'مثال: الكرادة' : 'e.g. Karrada'} maxLength={120} required />{fieldError('city')}</div>
          </div>
          <div className="co-field"><label htmlFor="landmark">{ar ? 'أقرب نقطة دالة (اختياري)' : 'Nearest landmark (optional)'}</label><input id="landmark" name="landmark" placeholder={ar ? 'مثال: قرب جامع…' : 'e.g. near … mosque'} maxLength={200} /></div>
          {zone && <p className="c1-eta"><Truck size={17} aria-hidden="true" /> <span>{ar ? 'يوصلك ' : 'Arrives '}<b>{deliveryWindow(zone, language)}</b></span></p>}
        </fieldset>
        {!altOpen && <button type="button" className="c1-link" onClick={() => { setAltOpen(true); requestAnimationFrame(() => document.getElementById('altPhone')?.focus()); }}><Plus size={18} aria-hidden="true" /> <u>{ar ? 'رقم ثاني (اختياري)' : 'Second number (optional)'}</u></button>}
        <div className="co-field" hidden={!altOpen}><label htmlFor="altPhone">{ar ? 'رقم ثاني (اختياري)' : 'Second number (optional)'}</label><div className="c1-input"><Smartphone size={20} aria-hidden="true" /><input {...fieldProps('altPhone')} type="tel" inputMode="tel" dir="ltr" placeholder="07XX XXX XXXX" maxLength={20} /></div>{fieldError('altPhone')}</div>

        {/* The note belongs to a new order; items joining an earlier order keep that order's note. */}
        {!appending && (noteOpen
          ? <div className="co-field"><label htmlFor="note">{ar ? 'ملاحظة على الطلب (اختياري)' : 'Order note (optional)'}</label><textarea id="note" name="note" rows={3} maxLength={500} autoFocus placeholder={ar ? 'مثال: اتصلوا بعد الساعة 4، أو الطلب هدية' : 'e.g. call after 4 pm, or this is a gift'} /></div>
          : <button type="button" className="c1-link" onClick={() => setNoteOpen(true)}><Plus size={18} aria-hidden="true" /> <u>{ar ? 'أضف ملاحظة على الطلب' : 'Add a note to the order'}</u></button>)}

        {!appending && <>
          <h2 className="c1-h"><CreditCard size={26} aria-hidden="true" /> {ar ? 'طريقة الدفع' : 'Payment method'}</h2>
          <div className="cs-pay" role="radiogroup" aria-label={ar ? 'طريقة الدفع' : 'Payment method'}>
            <label className={`cs-option ${payment === 'cod' ? 'is-on' : ''}`}><input type="radio" name="payment" value="cod" checked={payment === 'cod'} onChange={() => setPayment('cod')} /><span className="cs-radio" aria-hidden="true" /><div><strong>{ar ? 'الدفع عند الاستلام' : 'Cash on delivery'}</strong>{config.settings.codFee ? <span>{ar ? `تُضاف ${iqd(config.settings.codFee)} رسوم.` : `A ${iqd(config.settings.codFee)} fee applies.`}</span> : null}</div><Banknote size={26} aria-hidden="true" /></label>
            <label className={`cs-option ${payment === 'electronic' ? 'is-on' : ''}`}><input type="radio" name="payment" value="electronic" checked={payment === 'electronic'} onChange={() => setPayment('electronic')} /><span className="cs-radio" aria-hidden="true" /><div><strong>{ar ? 'الدفع الإلكتروني' : 'Electronic payment'}</strong></div>{isCard ? <span className="cs-cards"><MastercardMark /><VisaMark /></span> : <CreditCard size={24} aria-hidden="true" />}</label>
          </div>
          <div className="co-coupon">{coupon
            ? <div className="co-coupon-applied"><Tag size={14} aria-hidden="true" /><span><strong>{coupon.code}</strong> · {coupon.description}{coupon.freeShipping ? ` · ${ar ? 'توصيل مجاني' : 'free delivery'}` : ''}</span><button type="button" aria-label={t('Remove coupon')} onClick={() => { setCoupon(null); setCouponInput(''); }}><X size={14} /></button></div>
            : couponOpen
              ? <div className="co-coupon-form"><input aria-label={ar ? 'رمز الخصم' : 'Coupon code'} placeholder={ar ? 'رمز الخصم' : 'Coupon code'} value={couponInput} onChange={event => setCouponInput(event.target.value.toUpperCase())} onKeyDown={event => { if (event.key !== 'Enter') return; event.preventDefault(); if (couponInput.trim()) void applyCoupon(); }} autoFocus /><button type="button" disabled={!couponInput.trim() || checkingCoupon} onClick={() => void applyCoupon()}>{checkingCoupon ? <LoaderCircle size={14} className="spin" /> : (ar ? 'تطبيق' : 'Apply')}</button></div>
              : <button type="button" className="c1-link" onClick={() => setCouponOpen(true)}><Tag size={15} aria-hidden="true" /> <u>{ar ? 'عندك رمز خصم؟' : 'Have a coupon code?'}</u></button>}
            {couponError && <p className="co-error">{couponError}</p>}
          </div>
        </>}
        <p className="c1-trust"><ShieldCheck size={18} aria-hidden="true" /> {ar ? 'ضمان 3 سنوات على كل قطعة' : '3-year warranty on every piece'}</p>
        <p className="co-legal">{t('By continuing, you agree to our')} <Link href="/info/terms">{ar ? 'الشروط والأحكام' : 'terms & conditions'}</Link>.</p>

        <div className="cs-bar">
          {error && <p className="co-error co-error-box" role="alert">{error}</p>}
          <button type="submit" className="cs-next" disabled={submitting || !loaded}>{submitting
            ? <span className="c1-cta"><LoaderCircle size={18} className="spin" /> {payOnline ? (ar ? 'جارٍ فتح صفحة الدفع…' : 'Opening the payment page…') : appending ? (ar ? 'جارٍ الإضافة…' : 'Adding…') : (ar ? 'جارٍ تسجيل الطلب…' : 'Placing your order…')}</span>
            : <><span className="c1-cta">{payOnline ? (ar ? 'ادفع' : 'Pay') : appending ? (ar ? 'أضف على طلبي' : 'Add to my order') : (ar ? 'تأكيد الطلب' : 'Place order')}{loaded && shippingKnown && <>{!payOnline && <i aria-hidden="true">•</i>} <bdi>{iqd(total)}</bdi></>}</span>{arrow}</>}</button>
        </div>
      </form>
    </div>
  </main>;
}
