'use client';
import Link from '@/components/link';
import { useState } from 'react';
import { BellRing, Check, Clock, LoaderCircle, MessageCircle, Package, PackageCheck, RotateCcw, Send, Trash2, Users } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import { mediaSrc } from '@/lib/types';
import { api, useFlash } from './ui';
import { ago, Card, Kpi, PageHero } from './dash-ui';
import './stock-alerts.css';

export type AlertPerson = { id: number; name: string; phone: string; status: 'waiting' | 'contacted'; createdAt: string };
export type AlertGroup = { key: string; productId: string; name: string; nameAr: string; color: string; colorAr: string; size: string; sizeAr: string; image: string; stock: number; people: AlertPerson[] };
type Tab = 'ready' | 'waiting' | 'contacted';

/** Admin → Back-in-stock requests: who is waiting for which colour, ready to message once it is back. */
export function StockAlertsManager({ initial, base, api: direct = false }: { initial: AlertGroup[]; base: string; api?: boolean }) {
  const { language } = useLanguage();
  const ar = language === 'ar', lang = ar ? 'ar' : 'en';
  const tt = (en: string, a: string) => ar ? a : en;
  const [groups, setGroups] = useState(initial);
  const waitingIn = (g: AlertGroup) => g.people.filter(p => p.status === 'waiting');
  const contactedIn = (g: AlertGroup) => g.people.filter(p => p.status === 'contacted');
  const [tab, setTab] = useState<Tab>(initial.some(g => g.stock > 0 && waitingIn(g).length) ? 'ready' : 'waiting');
  const [busy, setBusy] = useState<number | null>(null);
  const { flash, success, fail } = useFlash();
  const sum = (list: AlertGroup[], pick: (g: AlertGroup) => AlertPerson[]) => list.reduce((n, g) => n + pick(g).length, 0);
  const waiting = sum(groups, waitingIn), contacted = sum(groups, contactedIn);
  const readyGroups = groups.filter(g => g.stock > 0);
  const ready = sum(readyGroups, waitingIn);
  const wanted = groups.filter(g => g.stock <= 0 && waitingIn(g).length).length;
  const peopleOf = (g: AlertGroup) => tab === 'contacted' ? contactedIn(g) : waitingIn(g);
  // Most requested first: that is also the order to restock in.
  const visible = (tab === 'ready' ? readyGroups : groups).filter(g => peopleOf(g).length).sort((a, b) => peopleOf(b).length - peopleOf(a).length);

  async function setStatus(p: AlertPerson, status: AlertPerson['status']) {
    setBusy(p.id);
    try {
      await api(`/api/admin/stock-alerts/${p.id}`, { method: 'PATCH', json: { status } });
      setGroups(gs => gs.map(g => ({ ...g, people: g.people.map(x => x.id === p.id ? { ...x, status } : x) })));
      success(status === 'contacted' ? tt('Marked as contacted.', 'انتقل إلى "تم التواصل".') : tt('Back on the waiting list.', 'رجع لقائمة الانتظار.'));
    } catch (e) { fail(e); } finally { setBusy(null); }
  }
  /** Sends the approved "it's back" text from the shop's own number. */
  async function send(p: AlertPerson) {
    setBusy(p.id);
    try {
      await api(`/api/admin/stock-alerts/${p.id}/whatsapp`, { method: 'POST' });
      setGroups(gs => gs.map(g => ({ ...g, people: g.people.map(x => x.id === p.id ? { ...x, status: 'contacted' as const } : x) })));
      success(tt(`Sent to ${p.name}.`, `انرسلت الرسالة إلى ${p.name}.`));
    } catch (e) { fail(e); } finally { setBusy(null); }
  }
  async function remove(p: AlertPerson) {
    if (!confirm(tt(`Delete ${p.name}'s request?`, `تمسح طلب ${p.name}؟`))) return;
    setBusy(p.id);
    try { await api(`/api/admin/stock-alerts/${p.id}`, { method: 'DELETE' }); setGroups(gs => gs.map(g => ({ ...g, people: g.people.filter(x => x.id !== p.id) }))); }
    catch (e) { fail(e); } finally { setBusy(null); }
  }
  // Customers are written to in Arabic whatever language the admin is in.
  const whatsapp = (g: AlertGroup, p: AlertPerson) => {
    const piece = `${g.nameAr}، اللون ${g.colorAr}${g.sizeAr ? `، ${g.sizeAr}` : ''}`;
    const link = `${base}/products/${g.productId}?color=${encodeURIComponent(g.color)}${g.size ? `&size=${encodeURIComponent(g.size)}` : ''}`;
    const text = g.stock > 0 ? `مرحباً ${p.name}، وياك أور للجلود. القطعة اللي طلبت نخبرك عنها توفرت: ${piece}.\nتگدر تطلبها من هنا:\n${link}` : `مرحباً ${p.name}، وياك أور للجلود بخصوص طلبك: ${piece}.`;
    return `https://wa.me/964${p.phone.replace(/^0/, '')}?text=${encodeURIComponent(text)}`;
  };
  const tabs: { key: Tab; label: string; n: number }[] = [
    { key: 'ready', label: tt('Back in stock', 'توفرت، راسلهم'), n: ready },
    { key: 'waiting', label: tt('All waiting', 'كل المنتظرين'), n: waiting },
    { key: 'contacted', label: tt('Contacted', 'تم التواصل'), n: contacted },
  ];
  return <main className="admin-page dash">
    {flash}
    <PageHero eyebrow={tt('Sales', 'المبيعات')} title={tt('Back-in-stock requests', 'طلبات "خبرني من يتوفر"')} description={tt('Shoppers who left their name and number on a sold-out piece. When the stock is back, message them from here.', 'زباين تركوا اسمهم ورقمهم على قطعة نافدة. من ترجع القطعة للمخزون، راسلهم من هنا.')} />
    <section className="dash-kpis" data-cols="4">
      <Kpi lang={lang} icon={<PackageCheck size={17} />} tone={ready ? 'danger' : 'success'} label={tt('Ready to message', 'لازم تراسلهم هسه')} value={ready} note={tt('their piece is back', 'قطعتهم رجعت للمخزون')} />
      <Kpi lang={lang} delay={50} icon={<Clock size={17} />} tone="gold" label={tt('Waiting', 'بالانتظار')} value={waiting} />
      <Kpi lang={lang} delay={100} icon={<Package size={17} />} tone="blue" label={tt('Sold-out pieces wanted', 'قطع نافدة عليها طلب')} value={wanted} />
      <Kpi lang={lang} delay={150} icon={<Check size={17} />} tone="success" label={tt('Contacted', 'تم التواصل')} value={contacted} />
    </section>
    <Card title={tt('Requests by piece', 'الطلبات حسب القطعة')} icon={<BellRing size={16} />}>
      <div className="sa-tabs"><div className="admin-segmented">{tabs.map(x => <button key={x.key} type="button" className={tab === x.key ? 'active' : ''} aria-pressed={tab === x.key} onClick={() => setTab(x.key)}>{x.label} ({x.n})</button>)}</div></div>
      {!visible.length ? <p className="admin-empty">{tab === 'ready' ? tt('No requested piece is back in stock yet.', 'ماكو قطعة مطلوبة رجعت للمخزون بعد.') : tab === 'waiting' ? tt('Nobody is waiting right now.', 'ماكو أحد بالانتظار حالياً.') : tt('Nobody contacted yet.', 'ما تواصلت ويه أحد بعد.')}</p>
        : <div className="sa-groups">{visible.map(g => { const people = peopleOf(g); return <section key={g.key} className={`sa-group${g.stock > 0 ? ' is-back' : ''}`}>
          <header className="sa-head">
            <img src={mediaSrc(g.image, 160)} alt="" width="56" height="56" loading="lazy" />
            <div><Link href={`/admin/products/${g.productId}`}>{ar ? g.nameAr : g.name}</Link><small>{ar ? g.colorAr : g.color}{g.size ? ` · ${ar ? g.sizeAr : g.size}` : ''}</small></div>
            <span className={`admin-badge ${g.stock > 0 ? 'success' : 'muted'}`}>{g.stock > 0 ? tt(`${g.stock} in stock`, `متوفر ${g.stock}`) : tt('Sold out', 'نافد')}</span>
            <b className="sa-count"><Users size={14} /> {people.length}</b>
          </header>
          <ul>{people.map(p => <li key={p.id}>
            <div className="sa-who"><b>{p.name}</b><a href={`tel:${p.phone}`} dir="ltr">{p.phone}</a><small>{ago(p.createdAt, lang)}</small></div>
            <div className="sa-actions">
              {direct && g.stock > 0 && p.status === 'waiting' && <button type="button" className="admin-btn admin-btn-primary admin-btn-sm" disabled={busy === p.id} onClick={() => void send(p)}>{busy === p.id ? <LoaderCircle size={14} className="spin" /> : <Send size={14} />} {tt('Send', 'ابعث الرسالة')}</button>}
              <a className={`admin-btn admin-btn-sm ${g.stock > 0 && p.status === 'waiting' && !direct ? 'admin-btn-primary' : 'admin-btn-ghost'}`} href={whatsapp(g, p)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> {tt('WhatsApp', 'واتساب')}</a>
              <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy === p.id} onClick={() => void setStatus(p, p.status === 'waiting' ? 'contacted' : 'waiting')}>{busy === p.id ? <LoaderCircle size={14} className="spin" /> : p.status === 'waiting' ? <Check size={14} /> : <RotateCcw size={14} />} {p.status === 'waiting' ? tt('Contacted', 'تم التواصل') : tt('Undo', 'رجّعه')}</button>
              <button type="button" className="admin-btn admin-btn-danger-ghost admin-btn-sm" disabled={busy === p.id} aria-label={tt(`Delete ${p.name}`, `مسح ${p.name}`)} onClick={() => void remove(p)}><Trash2 size={14} /></button>
            </div>
          </li>)}</ul>
        </section>; })}</div>}
    </Card>
  </main>;
}
