'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Check, Copy, Download, MessageCircleQuestion, QrCode, ShoppingBag, UserCheck, UsersRound } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { AudienceGroups } from '@/lib/marketing/data';
import { Card, fmt, Kpi, PageHero } from './dash-ui';
import { MarketingTabs, Notice } from './marketing-ui';
import './whatsapp.css';
import './marketing.css';
import './marketing-nasaq.css';

type Group = AudienceGroups['recency'][number];
/** Admin → Marketing → Audience: who agreed, how to get more people to agree, and who the customers are. */
export function MarketingAudience({ groups: g, sources, link, qr, asking, live, canSetup }: { groups: AudienceGroups; sources: { yes: Record<string, number>; no: number }; link: string; qr: string; asking: boolean; live: boolean; canSetup: boolean }) {
  const { language } = useLanguage(), ar = language === 'ar', lang = ar ? 'ar' as const : 'en' as const, tt = (en: string, a: string) => (ar ? a : en);
  const [copied, setCopied] = useState(false), y = sources.yes, on = asking && live;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* the link is on screen to copy by hand */ } };
  const state = <span className={`mk-status tone-${on ? 'ok' : 'wait'}`}>{on ? tt('Working', 'شغّالة') : asking ? tt('Starts when WhatsApp is live', 'تشتغل من يشتغل واتساب') : tt('Switched off', 'مطفية')}</span>;
  return <main className="admin-page dash mk-page">
    <PageHero eyebrow={tt('Marketing', 'التسويق')} title={tt('Audience & permission', 'الجمهور والموافقات')} description={tt('Campaigns go only to people who agreed. This page shows who they are and how to add more.', 'الحملات توصل بس للي وافق. هنا تشوف منو وافق وشلون تزيدهم.')} />
    <MarketingTabs tab="audience" ar={ar} />
    <section className="dash-kpis" data-cols="3">
      <Kpi lang={lang} icon={<UserCheck size={17} />} tone={g.agreed ? 'success' : 'danger'} label={tt('Agreed to offers', 'وافقوا على العروض')} value={g.agreed} note={tt(`of ${fmt(g.known)} people you know`, `من ${fmt(g.known)} زبون معروف`)} />
      <Kpi lang={lang} delay={50} icon={<MessageCircleQuestion size={17} />} tone="blue" label={tt('Not asked yet', 'بعدهم ما انسألوا')} value={g.known - g.agreed - g.refused} />
      <Kpi lang={lang} delay={100} icon={<UsersRound size={17} />} label={tt('Said no or stopped', 'رفضوا أو أوقفوها')} value={g.refused} note={tt('Never messaged with offers', 'ما توصلهم عروض أبداً')} />
    </section>
    <Card title={tt('Three ways to collect permission', 'ثلاث طرق تجمع بيها الموافقات')} icon={<UserCheck size={16} />}>
      <div className="mk-ways">
        <section><header><MessageCircleQuestion size={18} /><h3>{tt('After they confirm an order', 'بعد ما يأكد طلبه')}</h3></header><p>{tt('WhatsApp asks once, with two buttons: yes or no.', 'واتساب يسأله مرة وحدة بزرين: إي أو لا.')}</p><footer>{state}<b>{fmt(y.button ?? 0)}</b></footer></section>
        <section><header><ShoppingBag size={18} /><h3>{tt('A box at checkout', 'مربع بصفحة إكمال الطلب')}</h3></header><p>{tt('Under the phone number, never ticked for them.', 'تحت رقم الهاتف، والزبون هو يأشره.')}</p><footer>{state}<b>{fmt(y.checkout ?? 0)}</b></footer></section>
        <section><header><QrCode size={18} /><h3>{tt('A card in the parcel and stories', 'كارت بالطلبية وبالستوري')}</h3></header><p>{tt('They scan it, press send, and they are in.', 'يمسح الكود، يضغط إرسال، وينضاف لوحده.')}</p><footer>{link ? <span className="mk-status tone-ok">{tt('Ready', 'جاهز')}</span> : <span className="mk-status tone-wait">{tt('Needs a connected number', 'يحتاج ربط الرقم')}</span>}<b>{fmt(y.keyword ?? 0)}</b></footer></section>
      </div>
      {!asking && canSetup && <Notice tone="info">{tt('Asking is switched off.', 'سؤال الزباين مطفي.')} <Link href="/admin/whatsapp/setup">{tt('Turn it on', 'شغّله من الإعدادات')}</Link></Notice>}
      {link && <div className="mk-qr"><div className="mk-qr-code" role="img" aria-label={tt('QR code that joins the offers list', 'كود الاشتراك بالعروض')} dangerouslySetInnerHTML={{ __html: qr }} /><div>
        <h3>{tt('Your joining code', 'كود الاشتراك مالتك')}</h3><p className="wa-lead">{tt('Print it on the thank-you card, and put the link in your stories and bio.', 'اطبعه على كارت الشكر اللي بالطلبية، وحط الرابط بالستوري والبايو.')}</p>
        <div className="wa-copy mk-copy"><code dir="ltr">{link}</code><button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => void copy()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? tt('Copied', 'تم النسخ') : tt('Copy', 'نسخ')}</button></div>
        <a className="admin-btn admin-btn-primary" href="/api/admin/marketing/qr" download="ur-whatsapp-offers.png"><Download size={15} /> {tt('Download for printing', 'نزّله للطباعة')}</a></div></div>}
      <p className="wa-hint">{tt('Anyone can stop at any time by pressing the button under the offer or writing “ايقاف العروض”. Their order messages continue.', 'أي شخص يوقفها بأي وقت بالزر اللي تحت العرض، أو يكتب «ايقاف العروض». رسائل طلباته تبقى توصله.')}{y.staff ? ` ${tt(`${fmt(y.staff)} were added by staff from the customer page.`, `${fmt(y.staff)} انضافوا من صفحة الزبون بيد الموظفين.`)}` : ''}</p>
    </Card>
    <div className="mk-two">
      <Groups title={tt('Last purchase', 'آخر شراء')} rows={[...g.recency]} total={g.buyers} ar={ar} />
      <Groups title={tt('Loyalty', 'الرجوع للشراء')} rows={g.loyalty} total={g.buyers} ar={ar} />
      <Groups title={tt('What they bought', 'شنو اشتروا')} rows={g.categories} total={g.buyers} ar={ar} />
      <Groups title={tt('Governorates', 'المحافظات')} rows={g.places} total={g.buyers} ar={ar} />
    </div>
  </main>;
}
function Groups({ title, rows, total, ar }: { title: string; rows: Group[]; total: number; ar: boolean }) {
  return <Card title={title} icon={<UsersRound size={16} />}>{!total ? <p className="admin-empty">{ar ? 'بعد ماكو مشترين.' : 'No buyers yet.'}</p> : <ul className="mk-bars">{rows.map(r => <li key={r.key}><span>{ar ? r.ar : r.en}</span><i><em style={{ width: `${(r.n / total) * 100}%` }} /></i><b>{fmt(r.n)}</b><small>{ar ? `${fmt(r.agreed)} وافقوا` : `${fmt(r.agreed)} agreed`}</small></li>)}</ul>}</Card>;
}
