'use client';
import Link from '@/components/link';
import { BadgePercent, Gem, Gift, Megaphone, Plus, RotateCcw, ShoppingBag, Sparkles, Tag, Timer, UserCheck, type LucideIcon } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { MarketingIdea, MarketingOverview, StoreOffers } from '@/lib/marketing/data';
import { fmt } from './dash-ui';
import { CampaignStatus, Notice, ordersText, Row, Section, shortDay } from './marketing-ui';

const useText = () => { const { language } = useLanguage(), ar = language === 'ar'; return { ar, tt: (en: string, a: string) => (ar ? a : en), money: (n: number) => `${fmt(n)} ${ar ? 'د.ع' : 'IQD'}` }; };

/** Marketing → Campaigns: this month in four figures, then every campaign. */
export function MarketingCampaigns({ data: d, canManage, connected, live, costIqd }: { data: MarketingOverview; canManage: boolean; connected: boolean; live: boolean; costIqd: number }) {
  const { ar, tt, money } = useText();
  const when = (c: MarketingOverview['campaigns'][number]) => {
    if ((c.status === 'rejected' || c.status === 'paused') && c.reason) return c.reason;
    if (!c.startedAt) return c.sendAt ? tt(`Starts ${shortDay(c.sendAt, false)}`, `تبدي ${shortDay(c.sendAt, true)}`) : tt(`Made ${shortDay(c.createdAt, false)}, not sent yet`, `انكتبت ${shortDay(c.createdAt, true)}، وبعدها ما انرسلت`);
    const s = c.stats, day = shortDay(c.startedAt, ar);
    return s ? tt(`${day} · ${fmt(s.sent)} sent · ${fmt(s.read)} read · ${fmt(s.clicked)} pressed`, `${day} · انرسلت ${fmt(s.sent)} · انقرت ${fmt(s.read)} · ضغطوا الزر ${fmt(s.clicked)}`) : day;
  };
  return <>
    {!connected ? <Notice tone="warn">{tt('The shop’s number is not connected yet. You can prepare campaigns now and send them later.', 'رقم المتجر بعده ما مربوط بواتساب. تكدر تجهز الحملات هسه وترسلها بعد الربط.')} <Link href="/admin/whatsapp/setup">{tt('Connect it', 'اربطه')}</Link></Notice>
      : !live ? <Notice tone="info">{tt('WhatsApp is not live yet, so campaigns cannot be sent.', 'واتساب بعده مو شغّال للزباين، فالحملات ما تنرسل.')} <Link href="/admin/whatsapp/setup">{tt('Settings', 'الإعدادات')}</Link></Notice> : null}
    <dl className="mks-card mks-figures">
      <div><dt>{tt('Agreed to offers', 'وافقوا على العروض')}</dt><dd>{fmt(d.agreed)}</dd><p>{tt(`of ${fmt(d.known)} people you know`, `من ${fmt(d.known)} زبون معروف`)}</p></div>
      <div><dt>{tt('Came back and bought', 'رجعوا واشتروا')}</dt><dd>{fmt(d.repeat)}</dd><p>{tt(`of ${fmt(d.buyers)} buyers`, `من ${fmt(d.buyers)} مشتري`)}</p></div>
      <div><dt>{tt('Campaign sales this month', 'مبيعات الحملات هذا الشهر')}</dt><dd>{money(d.month.directRevenue)}</dd><p>{ordersText(d.month.direct, ar)}</p></div>
      <div><dt>{tt('Campaign cost this month', 'كلفة الحملات هذا الشهر')}</dt><dd>{money(Math.round(d.month.paid * costIqd))}</dd><p>{tt(`${fmt(d.month.sent)} messages sent`, `${fmt(d.month.sent)} رسالة انرسلت`)}</p></div>
    </dl>
    {d.agreed === 0 && <Section icon={UserCheck} title={tt('Start here: ask for permission', 'ابدأ من هنا: خذ موافقة الزباين')} text={tt('Campaigns go only to people who said yes. Sending offers to people who did not ask gets the number reported and blocked by Meta, and order messages stop with it.', 'الحملات توصل بس للي قال إي. العروض لناس ما طلبتها تخلي الرقم ينبلغ عنه وتحظره Meta، وتوقف وياه رسائل الطلبات.')}>
      <Link href="/admin/marketing/audience" className="admin-btn admin-btn-primary">{tt('See the ways to collect it', 'شوف طرق جمع الموافقات')}</Link>
    </Section>}
    <Section icon={Megaphone} title={tt('Campaigns', 'الحملات')} text={tt('Open one to see who got it, who read it and what it sold.', 'افتح أي حملة وشوف منو وصلته، منو قراها، وشكد باعت.')} action={canManage && <Link href="/admin/marketing/campaigns/new" className="admin-btn admin-btn-primary"><Plus size={16} /> {tt('New campaign', 'حملة جديدة')}</Link>}>
      {!d.campaigns.length ? <p className="admin-empty">{tt('No campaign yet.', 'بعد ماكو حملة.')} <Link href="/admin/marketing/ideas" className="admin-link">{tt('Start from a ready idea', 'ابدأ من فكرة جاهزة')}</Link></p>
        : <ul className="mks-rows">{d.campaigns.map(c => <Row key={c.id} icon={Megaphone} href={`/admin/marketing/campaigns/${c.id}`} title={c.name} text={when(c)}><CampaignStatus status={c.status} ar={ar} /><span className="mks-value is-wide">{c.startedAt && c.stats && <><b>{money(c.stats.directRevenue)}</b><small>{ordersText(c.stats.direct, ar)}</small></>}</span></Row>)}</ul>}
    </Section>
  </>;
}

const IDEA_ICONS: Record<string, LucideIcon> = { pair: ShoppingBag, back: RotateCcw, new: Sparkles, thanks: Gem, offer: Timer };
/** Marketing → Ready ideas: each with who it suits and how many of them can receive it today. */
export function MarketingIdeas({ ideas, canManage }: { ideas: MarketingIdea[]; canManage: boolean }) {
  const { ar, tt } = useText();
  return <Section icon={Sparkles} title={tt('Ready ideas for your customers', 'أفكار جاهزة على زباينك')} text={tt('The text is written and the audience is chosen. You review and change what you like before sending.', 'النص مكتوب والجمهور محدد. تراجعها وتغير اللي تريده قبل الإرسال.')}>
    <ul className="mks-rows">{ideas.map(i => <Row key={i.key} icon={IDEA_ICONS[i.key] ?? Sparkles} title={ar ? i.ar : i.en} text={ar ? i.whyAr : i.whyEn}>
      <span className="mks-value"><b>{fmt(i.reach.ready)}</b><small>{tt(`can get it, of ${fmt(i.reach.matched)}`, `توصلهم هسه من ${fmt(i.reach.matched)}`)}</small></span>
      {canManage && <Link className="admin-btn admin-btn-ghost admin-btn-sm" href={`/admin/marketing/campaigns/new?idea=${i.key}`}>{tt('Prepare it', 'جهّزها')}</Link>}
    </Row>)}</ul>
  </Section>;
}

const SOURCES: Record<string, [string, string]> = { website: ['الموقع', 'Website'], whatsapp: ['واتساب', 'WhatsApp'], instagram: ['إنستغرام', 'Instagram'], facebook: ['فيسبوك', 'Facebook'], tiktok: ['تيك توك', 'TikTok'], phone: ['اتصال', 'Phone'], store: ['المحل', 'Shop'], other: ['غيرها', 'Other'] };
/** Marketing → Offers & order sources. */
export function MarketingStore({ data: d }: { data: StoreOffers }) {
  const { ar, tt, money } = useText(), top = Math.max(1, ...d.sources.map(s => s.n));
  return <>
    <Section icon={BadgePercent} title={tt('Offers in the store', 'العروض بالمتجر')} text={tt('What a shopper sees on the site right now.', 'اللي يشوفه الزبون هسه بالموقع.')}><ul className="mks-rows">
      <Row icon={BadgePercent} href="/admin/promotions" title={tt('Offers & sales', 'العروض والتخفيضات')} text={d.promotions ? tt(`${d.promotions} running now`, `${d.promotions} شغّال هسه`) : tt('None running', 'ماكو عرض شغّال')} />
      <Row icon={Tag} href="/admin/coupons" title={tt('Coupons', 'كوبونات الخصم')} text={d.coupons ? tt(`${d.coupons} active`, `${d.coupons} فعّال`) : tt('No coupon yet', 'بعد ماكو كوبون')} />
      <Row icon={Gift} href="/admin/bundles" title={tt('Bundles', 'البكجات')} text={tt('Pieces sold together', 'قطع تنباع سوية')} />
    </ul></Section>
    <Section icon={ShoppingBag} title={tt('Where orders came from', 'الطلبات منين إجت')} text={tt('Last 30 days, without cancelled and returned orders.', 'آخر 30 يوم، بدون الملغية والمرتجعة.')}>
      {!d.sources.length ? <p className="admin-empty">{tt('No orders in this period.', 'ماكو طلبات بهذه الفترة.')}</p> : <ul className="mk-bars">{d.sources.map(s => <li key={s.source}><span>{SOURCES[s.source]?.[ar ? 0 : 1] ?? s.source}</span><i><em style={{ width: `${(s.n / top) * 100}%` }} /></i><b>{fmt(s.n)}</b><small>{money(s.sales)}</small></li>)}</ul>}
    </Section>
  </>;
}
