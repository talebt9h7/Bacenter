'use client';
import Link from 'next/link';
import { BadgePercent, Gift, HandCoins, Megaphone, MousePointerClick, Plus, Repeat, Tag, UserCheck, Wallet } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { MarketingOverview } from '@/lib/marketing/data';
import { Card, fmt, Kpi, PageHero } from './dash-ui';
import { CampaignStatus, MarketingTabs, Notice, ordersText, people, shortDay } from './marketing-ui';
import './whatsapp.css';
import './marketing.css';
import './marketing-nasaq.css';

const SOURCES: Record<string, [string, string]> = { website: ['الموقع', 'Website'], whatsapp: ['واتساب', 'WhatsApp'], instagram: ['إنستغرام', 'Instagram'], facebook: ['فيسبوك', 'Facebook'], tiktok: ['تيك توك', 'TikTok'], phone: ['اتصال', 'Phone'], store: ['المحل', 'Shop'], other: ['غيرها', 'Other'] };
/** Admin → Marketing: what campaigns brought and what to send next. */
export function MarketingHub({ data: d, canManage, connected, live, costIqd }: { data: MarketingOverview; canManage: boolean; connected: boolean; live: boolean; costIqd: number }) {
  const { language } = useLanguage(), ar = language === 'ar', lang = ar ? 'ar' as const : 'en' as const, tt = (en: string, a: string) => (ar ? a : en);
  const cost = Math.round(d.month.paid * costIqd), top = Math.max(1, ...d.sources.map(s => s.n)), money = (n: number) => `${fmt(n)} ${tt('IQD', 'د.ع')}`;
  return <main className="admin-page dash mk-page">
    <PageHero eyebrow={tt('Marketing', 'التسويق')} title={tt('Campaigns', 'الحملات')} description={tt('Bring customers back with WhatsApp messages, and see exactly what each one sold.', 'رجّع زباينك برسائل واتساب، وشوف كل حملة شكد باعت بالضبط.')}
      actions={canManage ? <Link href="/admin/marketing/campaigns/new" className="dash-btn primary"><Plus size={16} /> {tt('New campaign', 'حملة جديدة')}</Link> : null} />
    {!connected ? <Notice tone="warn">{tt('The shop’s number is not connected yet. You can prepare campaigns now and send them later.', 'رقم المتجر بعده ما مربوط بواتساب. تكدر تجهز الحملات هسه وترسلها بعد الربط.')} <Link href="/admin/whatsapp/setup">{tt('Connect it', 'اربطه')}</Link></Notice>
      : !live ? <Notice tone="info">{tt('WhatsApp is not live yet, so campaigns cannot be sent.', 'واتساب بعده مو شغّال للزباين، فالحملات ما تنرسل.')} <Link href="/admin/whatsapp/setup">{tt('Settings', 'الإعدادات')}</Link></Notice> : null}
    <MarketingTabs tab="home" ar={ar} />
    <section className="dash-kpis" data-cols="4">
      <Kpi lang={lang} icon={<UserCheck size={17} />} tone={d.agreed ? 'success' : 'danger'} label={tt('Agreed to offers', 'وافقوا على العروض')} value={d.agreed} note={tt(`of ${fmt(d.known)} people you know`, `من ${fmt(d.known)} زبون معروف`)} href="/admin/marketing/audience" />
      <Kpi lang={lang} delay={50} icon={<Repeat size={17} />} tone="blue" label={tt('Came back and bought', 'رجعوا واشتروا')} value={d.repeat} note={tt(`of ${fmt(d.buyers)} buyers`, `من ${fmt(d.buyers)} مشتري`)} />
      <Kpi lang={lang} delay={100} icon={<HandCoins size={17} />} tone="success" label={tt('Direct campaign sales this month', 'مبيعات الحملات هذا الشهر')} value={d.month.directRevenue} format={money} note={ordersText(d.month.direct, ar)} />
      <Kpi lang={lang} delay={150} icon={<Wallet size={17} />} tone="gold" label={tt('Campaign cost this month', 'كلفة الحملات هذا الشهر')} value={cost} format={money} note={tt(`${fmt(d.month.sent)} messages sent`, `${fmt(d.month.sent)} رسالة انرسلت`)} />
    </section>
    {d.agreed === 0 && <Card title={tt('Start here: ask for permission', 'ابدأ من هنا: خذ موافقة الزباين')} icon={<UserCheck size={16} />} className="mk-first">
      <p className="wa-lead">{tt('Campaigns go only to people who said yes. Sending offers to people who did not ask gets the number reported and blocked by Meta, and order messages stop with it.', 'الحملات توصل بس للي قال إي. العروض لناس ما طلبتها تخلي الرقم ينبلغ عنه وتحظره Meta، وتوقف وياه رسائل الطلبات.')}</p>
      <Link href="/admin/marketing/audience" className="admin-btn admin-btn-primary">{tt('See the ways to collect it', 'شوف طرق جمع الموافقات')}</Link>
    </Card>}
    <Card title={tt('Campaigns', 'كل الحملات')} icon={<Megaphone size={16} />} delay={60}>
      {!d.campaigns.length ? <p className="admin-empty">{tt('No campaign yet. Start from one of the ideas below.', 'بعد ماكو حملة. ابدأ من وحدة من الأفكار اللي تحت.')}</p>
        : <ul className="mk-list">{d.campaigns.map(c => { const s = c.startedAt ? c.stats : null; return <li key={c.id}><Link href={`/admin/marketing/campaigns/${c.id}`}>
          <span className="mk-camp-head"><Megaphone size={16} aria-hidden="true" /><b>{c.name}</b><CampaignStatus status={c.status} ar={ar} /></span>
          <small>{c.startedAt ? tt(`Sent ${shortDay(c.startedAt, false)}`, `انرسلت ${shortDay(c.startedAt, true)}`) : c.sendAt ? tt(`Starts ${shortDay(c.sendAt, false)}`, `تبدي ${shortDay(c.sendAt, true)}`) : tt(`Made ${shortDay(c.createdAt, false)}, not sent yet`, `انكتبت ${shortDay(c.createdAt, true)}، وبعدها ما انرسلت`)}</small>
          {(c.status === 'rejected' || c.status === 'paused') && c.reason && <span className="mk-camp-why">{c.reason}</span>}
          {s && <span className="mk-tiles">{([[tt('Sent', 'انرسلت'), fmt(s.sent)], [tt('Read', 'انقرت'), fmt(s.read)], [tt('Pressed', 'ضغطوا الزر'), fmt(s.clicked)], [tt('Orders', 'طلبات'), fmt(s.direct)], [tt('Sales', 'المبيعات'), money(s.directRevenue)], [tt('Cost', 'الكلفة'), money(Math.round(s.paid * costIqd))]] as const).map(([l, v]) => <span key={l}><small>{l}</small><b>{v}</b></span>)}</span>}
        </Link></li>; })}</ul>}
    </Card>
    <Card title={tt('Ideas for your customers', 'أفكار جاهزة على زباينك')} icon={<MousePointerClick size={16} />} delay={90}>
      <ul className="mk-ideas">{d.ideas.map(i => <li key={i.key}>
        <b>{ar ? i.ar : i.en}</b><p>{ar ? i.whyAr : i.whyEn}</p>
        <span className="mk-reach"><strong>{fmt(i.reach.matched)}</strong> {tt('match', 'ينطبق عليهم')} <i aria-hidden="true">·</i> <strong>{fmt(i.reach.ready)}</strong> {tt('can receive it now', 'توصلهم هسه')}</span>
        {canManage && <Link className="admin-btn admin-btn-ghost admin-btn-sm" href={`/admin/marketing/campaigns/new?idea=${i.key}`}>{tt('Prepare it', 'جهّزها')}</Link>}
      </li>)}</ul>
    </Card>
    <div className="mk-two">
      <Card title={tt('Where orders came from, last 30 days', 'الطلبات منين إجت، آخر 30 يوم')} icon={<Megaphone size={16} />} delay={120}>
        {!d.sources.length ? <p className="admin-empty">{tt('No orders in this period.', 'ماكو طلبات بهذه الفترة.')}</p> : <ul className="mk-bars">{d.sources.map(s => <li key={s.source}><span>{SOURCES[s.source]?.[ar ? 0 : 1] ?? s.source}</span><i><em style={{ width: `${(s.n / top) * 100}%` }} /></i><b>{fmt(s.n)}</b><small>{money(s.sales)}</small></li>)}</ul>}
      </Card>
      <Card title={tt('Offers in the store', 'العروض بالمتجر')} icon={<BadgePercent size={16} />} delay={140}>
        <ul className="mk-links">
          <li><Link href="/admin/promotions"><BadgePercent size={17} /><span><b>{tt('Offers & sales', 'العروض والتخفيضات')}</b><small>{d.promotions ? tt(`${d.promotions} running now`, `${d.promotions} شغّال هسه`) : tt('None running', 'ماكو عرض شغّال')}</small></span></Link></li>
          <li><Link href="/admin/coupons"><Tag size={17} /><span><b>{tt('Coupons', 'كوبونات الخصم')}</b><small>{d.coupons ? tt(`${d.coupons} active`, `${d.coupons} فعّال`) : tt('No coupon yet', 'بعد ماكو كوبون')}</small></span></Link></li>
          <li><Link href="/admin/bundles"><Gift size={17} /><span><b>{tt('Bundles', 'البكجات')}</b><small>{tt('Pieces sold together', 'قطع تنباع سوية')}</small></span></Link></li>
        </ul>
      </Card>
    </div>
  </main>;
}
