'use client';
import Link from '@/components/link';
import { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, Banknote, CreditCard, RotateCcw, WalletCards } from 'lucide-react';
import { mediaSrc, mediaSrcSet, primaryImage, type Product } from '@/lib/types';
import { variantPricing } from '@/lib/variants';
import { CARD_OPTIONS, CASH_OPTIONS, findWallets, hasExtra, inFamily, isTextured, walletsOf, type Answers, type ColorFamily, type Extra, type Finish, type Miss } from '@/lib/wallet-finder';
import { useLanguage } from './language-provider';
import { useStore } from './store-provider';

type T = [en: string, ar: string];
const CARDS: Record<number, T> = { 6: ['Up to 6', 'لحد 6'], 9: ['7 to 9', '7 إلى 9'], 12: ['10 or more', '10 أو أكثر'] };
const CASH: Record<number, T> = { 0: ['I don’t carry cash', 'ما أشيل كاش'], 35: ['Up to 35 notes', 'لحد 35 ورقة'], 60: ['36 to 60 notes', '36 إلى 60 ورقة'], 150: ['More than 60', 'أكثر من 60'] };
const FINISH: Record<Finish, T> = { plain: ['Plain', 'سادة'], textured: ['Patterned', 'مزخرف'] };
const COLORS: Record<ColorFamily, T> = { brown: ['Brown', 'بني'], black: ['Black', 'أسود'], green: ['Green', 'أخضر'], maroon: ['Maroon', 'ماروني'] };
const HEX: Record<ColorFamily, string> = { brown: '#7a4526', black: '#1c1a18', green: '#4d6a50', maroon: '#6b2a33' };
const EXTRAS: Record<Extra, T> = { clip: ['Money clip', 'مشبك حديد للفلوس'], magsafe: ['MagSafe', 'ماك سيف (تلزگ بالموبايل)'], phone: ['Phone pocket', 'جيب للموبايل'], slim: ['Slim', 'نحيفة'] };
const keys = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[];
const EMPTY: Answers = { cards: null, cash: null, finish: null, color: null, extra: null };

function read(search: string): Answers {
  const q = new URLSearchParams(search);
  const num = (key: string, options: readonly number[]) => { const v = q.get(key); return v !== null && options.includes(Number(v)) && v !== '' ? Number(v) : null; };
  const one = <K extends string>(key: string, options: Record<K, unknown>) => { const v = q.get(key); return v && Object.hasOwn(options, v) ? v as K : null; };
  return { cards: num('cards', CARD_OPTIONS), cash: num('cash', CASH_OPTIONS), finish: one('finish', FINISH), color: one('color', COLORS), extra: one('extra', EXTRAS) };
}

/** Link to the finder, shown on the homepage and on the wallet and "shop all" pages. */
export function WalletFinderBanner() {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const Arrow = ar ? ArrowLeft : ArrowRight;
  return <Link href="/find-your-wallet" className="wf-banner"><WalletCards size={30} strokeWidth={1.4} aria-hidden="true" /><span><b>{ar ? 'محتار يا محفظة تناسبك؟' : 'Not sure which wallet fits you?'}</b><small>{ar ? 'گلنا كم بطاقة وكم ورقة نقدية تشيل، ونطلعلك المناسبة.' : 'Tell us how many cards and notes you carry.'}</small></span><Arrow size={20} aria-hidden="true" /></Link>;
}

/** The finder page: two questions decide the size, three optional ones the look. Results update as you tap. */
export function WalletFinder({ products, initialSearch }: { products: Product[]; initialSearch: string }) {
  const { language } = useLanguage();
  const { moneyIqd } = useStore();
  const ar = language === 'ar';
  const say = (t: T) => ar ? t[1] : t[0];
  const [answers, setAnswers] = useState<Answers>(() => read(typeof window === 'undefined' ? initialSearch : window.location.search));
  // Kept in the link: coming back from a product shows the same answers, and the result can be shared.
  useEffect(() => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(answers)) if (v !== null && v !== undefined) q.set(k, String(v));
    const next = window.location.pathname + (q.size ? `?${q}` : '');
    if (next !== window.location.pathname + window.location.search) window.history.replaceState(window.history.state, '', next);
  }, [answers]);
  const wallets = useMemo(() => walletsOf(products), [products]);
  // Offer only wishes that some wallet in stock can meet.
  const stocked = useMemo(() => wallets.flatMap(w => w.product.colors.filter(c => c.stock > 0 && c.images.length).map(c => ({ product: w.product, c }))), [wallets]);
  const finishes = keys(FINISH).filter(f => stocked.some(s => isTextured(s.c) === (f === 'textured')));
  const colors = keys(COLORS).filter(f => stocked.some(s => inFamily(s.c, f)));
  const extras = keys(EXTRAS).filter(e => stocked.some(s => hasExtra(s.product, s.c, e)));
  const matches = useMemo(() => findWallets(wallets, answers), [wallets, answers]);
  const ready = answers.cards !== null && answers.cash !== null;
  const missing = matches[0]?.missing ?? [];
  const missText = (m: Miss) => m === 'color' ? say(COLORS[answers.color!]) : m === 'finish' ? say(FINISH[answers.finish!]) : say(EXTRAS[answers.extra!]);
  const set = (patch: Partial<Answers>) => setAnswers(a => ({ ...a, ...patch }));
  const chip = (id: string, active: boolean, label: React.ReactNode, onClick: () => void) => <button key={id} type="button" aria-pressed={active} className={active ? 'active' : ''} onClick={onClick}>{label}</button>;
  return <main className="wf-page" dir={ar ? 'rtl' : 'ltr'}>
    <header className="wf-intro"><h1>{ar ? 'اختار محفظتك' : 'Find your wallet'}</h1><p>{ar ? 'جاوب على سؤالين ونطلعلك المحفظة اللي تكفيك. والباقي حسب ذوقك.' : 'Two questions decide the size. The rest is up to your taste.'}</p></header>
    <div className="wf-layout">
      <div className="wf-questions">
        <fieldset><legend><CreditCard size={19} aria-hidden="true" /> {ar ? 'كم بطاقة تشيل؟' : 'How many cards do you carry?'}</legend><div className="wf-chips">{CARD_OPTIONS.map(n => chip(`c${n}`, answers.cards === n, say(CARDS[n]), () => set({ cards: n })))}</div></fieldset>
        <fieldset><legend><Banknote size={19} aria-hidden="true" /> {ar ? 'كم ورقة نقدية؟' : 'How many notes?'}</legend><div className="wf-chips">{CASH_OPTIONS.map(n => chip(`m${n}`, answers.cash === n, say(CASH[n]), () => set({ cash: n })))}</div></fieldset>
        {finishes.length > 1 && <fieldset><legend>{ar ? 'سادة لو مزخرف؟' : 'Plain or patterned?'} <em>{ar ? 'اختياري' : 'optional'}</em></legend><div className="wf-chips">{chip('f-any', !answers.finish, ar ? 'ما يفرق' : 'Either', () => set({ finish: null }))}{finishes.map(f => chip(f, answers.finish === f, say(FINISH[f]), () => set({ finish: f })))}</div></fieldset>}
        {colors.length > 1 && <fieldset><legend>{ar ? 'شنو اللون؟' : 'Which colour?'} <em>{ar ? 'اختياري' : 'optional'}</em></legend><div className="wf-chips">{chip('k-any', !answers.color, ar ? 'ما يفرق' : 'Any', () => set({ color: null }))}{colors.map(c => chip(c, answers.color === c, <><i style={{ background: HEX[c] }} aria-hidden="true" />{say(COLORS[c])}</>, () => set({ color: c })))}</div></fieldset>}
        {extras.length > 0 && <fieldset><legend>{ar ? 'تريد بيها شي خاص؟' : 'Anything special?'} <em>{ar ? 'اختياري' : 'optional'}</em></legend><div className="wf-chips">{chip('x-any', !answers.extra, ar ? 'لا' : 'No', () => set({ extra: null }))}{extras.map(x => chip(x, answers.extra === x, say(EXTRAS[x]), () => set({ extra: x })))}</div></fieldset>}
        {ready && matches.length > 0 && <button type="button" className="wf-jump" onClick={() => document.getElementById('wf-results')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>{ar ? (matches.length === 1 ? 'شوف المحفظة المناسبة' : matches.length === 2 ? 'شوف محفظتين مناسبة' : `شوف ${matches.length} محافظ مناسبة`) : `See ${matches.length} match${matches.length === 1 ? '' : 'es'}`} <ArrowDown size={18} aria-hidden="true" /></button>}
      </div>
      <section id="wf-results" className="wf-results" aria-live="polite" aria-label={ar ? 'المحافظ المناسبة' : 'Matching wallets'}>
        {!ready ? <p className="wf-wait">{ar ? 'اختار عدد البطاقات والأوراق النقدية حتى تطلعلك النتيجة.' : 'Choose your cards and notes to see your match.'}</p>
          : !matches.length ? <div className="wf-wait"><p>{ar ? 'ماكو محفظة متوفرة هسه بهاي السعة.' : 'No wallet in stock holds that much right now.'}</p><Link className="button button-outline" href="/products/category/wallets">{ar ? 'شوف كل المحافظ' : 'See all wallets'}</Link></div>
          : <>
            <div className="wf-results-head"><h2>{missing.length ? (ar ? 'أقرب شي لطلبك' : 'Closest to what you asked') : (ar ? 'هاي تناسبك' : 'These fit you')}</h2><button type="button" onClick={() => setAnswers(EMPTY)}><RotateCcw size={15} aria-hidden="true" /> {ar ? 'من جديد' : 'Start over'}</button></div>
            {missing.length > 0 && <p className="wf-note">{ar ? `بهاي السعة ماكو متوفر هسه: ${missing.map(missText).join('، ')}. هاي تكفي بطاقاتك وفلوسك:` : `Not in stock at this size: ${missing.map(missText).join(', ')}. These hold what you carry:`}</p>}
            <ul>{matches.map(m => { const name = ar ? m.product.nameAr || m.product.name : m.product.name; const color = ar ? m.variant.nameAr || m.variant.name : m.variant.name; const size = ar ? m.variant.sizeAr : m.variant.size; const price = variantPricing(m.product, m.variant).price; return <li key={m.product.id}><Link href={`/products/${m.product.id}?color=${encodeURIComponent(m.variant.name)}${m.variant.size ? `&size=${encodeURIComponent(m.variant.size)}` : ''}`}>
              <img src={mediaSrc(primaryImage(m.variant), 480)} srcSet={mediaSrcSet(primaryImage(m.variant), [320, 480, 640])} sizes="(max-width:700px) 40vw, 260px" alt="" />
              <span className="wf-info"><b>{name}</b><small>{color}{size ? ` · ${size}` : ''}</small><span className="wf-fit"><span><CreditCard size={15} aria-hidden="true" /> {ar ? `لحد ${m.cards} ${m.cards <= 10 ? 'بطاقات' : 'بطاقة'}` : `up to ${m.cards} cards`}</span>{m.cash ? <span><Banknote size={15} aria-hidden="true" /> {ar ? `لحد ${m.cash} ورقة` : `up to ${m.cash} notes`}</span> : null}</span><strong>{moneyIqd(price)}</strong></span>
            </Link></li>; })}</ul>
          </>}
      </section>
    </div>
  </main>;
}
