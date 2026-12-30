'use client';
import { useState } from 'react';
import { BellRing, CalendarDays, Check, Copy, Download, MapPin, MessageCircleQuestion, QrCode, Repeat, ShoppingBag, UserCheck, UserX, type LucideIcon } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { AudienceGroups } from '@/lib/marketing/data';
import { api, useFlash } from './ui';
import { fmt } from './dash-ui';
import { Row, Section } from './marketing-ui';

type Counts = Pick<AudienceGroups, 'known' | 'agreed' | 'refused'>;
/** Marketing → Permission: who agreed to offers and the three ways more people can. */
export function MarketingPermission({ counts: g, sources, link, qr, asking, live, canSetup }: { counts: Counts; sources: { yes: Record<string, number>; no: number }; link: string; qr: string; asking: boolean; live: boolean; canSetup: boolean }) {
  const { language } = useLanguage(), ar = language === 'ar', tt = (en: string, a: string) => (ar ? a : en), { flash, success, fail } = useFlash();
  const [copied, setCopied] = useState(false), [on, setOn] = useState(asking), [busy, setBusy] = useState(false), y = sources.yes;
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* the link is on screen to copy by hand */ } };
  const toggle = async (value: boolean) => { setOn(value); setBusy(true); try { await api('/api/admin/whatsapp/settings', { method: 'PUT', json: { askMarketing: value } }); success(value ? tt('Asking is on.', 'اشتغل السؤال.') : tt('Asking is off.', 'انطفى السؤال.')); } catch (e) { setOn(!value); fail(e); } finally { setBusy(false); } };
  return <>
    {flash}
    <dl className="mks-card mks-figures is-three">
      <div><dt>{tt('Agreed to offers', 'وافقوا على العروض')}</dt><dd className="is-good">{fmt(g.agreed)}</dd><p>{tt(`of ${fmt(g.known)} people you know`, `من ${fmt(g.known)} زبون معروف`)}</p></div>
      <div><dt>{tt('No answer yet', 'بعدهم ما جاوبوا')}</dt><dd>{fmt(g.known - g.agreed - g.refused)}</dd><p>{tt('No offers until they agree', 'ما توصلهم عروض لحد ما يوافقون')}</p></div>
      <div><dt>{tt('Said no or stopped', 'رفضوا أو أوقفوها')}</dt><dd>{fmt(g.refused)}</dd><p>{tt('Never messaged with offers', 'ما توصلهم عروض أبداً')}</p></div>
    </dl>
    <Section icon={UserCheck} title={tt('Collecting permission', 'جمع الموافقات')} text={tt('Campaigns go only to people who agreed. The number beside each way is how many agreed through it.', 'الحملات توصل بس للي وافق. الرقم يم كل طريقة هو كم واحد وافق عن طريقها.')}><ul className="mks-rows">
      <Row icon={BellRing} title={tt('Ask customers', 'اسأل الزباين')} text={!live ? tt('Starts working when WhatsApp is live.', 'يبدي يشتغل من يشتغل واتساب.') : tt('Turns the first two ways on or off together.', 'يشغّل أول طريقتين أو يطفيهم سوية.')}>
        <label className="mks-switch"><input type="checkbox" role="switch" checked={on} disabled={!canSetup || busy} aria-label={tt('Ask customers about offers', 'سؤال الزباين عن العروض')} onChange={e => void toggle(e.target.checked)} /><span aria-hidden="true" /></label></Row>
      <Row icon={MessageCircleQuestion} title={tt('After they confirm an order', 'بعد ما يأكد طلبه')} text={tt('WhatsApp asks once, with two buttons: yes or no.', 'واتساب يسأله مرة وحدة بزرين: إي أو لا.')}><span className="mks-count">{fmt(y.button ?? 0)}</span></Row>
      <Row icon={ShoppingBag} title={tt('A box at checkout', 'مربع بصفحة إكمال الطلب')} text={tt('Under the phone number, never ticked for them.', 'تحت رقم الهاتف، والزبون هو يأشره.')}><span className="mks-count">{fmt(y.checkout ?? 0)}</span></Row>
      <Row icon={QrCode} title={tt('A card in the parcel and stories', 'كارت بالطلبية وبالستوري')} text={link ? tt('They scan it, press send, and they are in.', 'يمسح الكود، يضغط إرسال، وينضاف لوحده.') : tt('Appears here once the number is connected.', 'يطلع الكود هنا من ينربط الرقم.')}><span className="mks-count">{fmt(y.keyword ?? 0)}</span></Row>
      {!!y.staff && <Row icon={UserCheck} title={tt('Added by staff', 'ضافوهم الموظفين')} text={tt('From the customer page.', 'من صفحة الزبون.')}><span className="mks-count">{fmt(y.staff)}</span></Row>}
    </ul></Section>
    {link && <Section icon={QrCode} title={tt('Your joining code', 'كود الاشتراك مالتك')} text={tt('Print it on the thank-you card, and put the link in your stories and bio.', 'اطبعه على كارت الشكر اللي بالطلبية، وحط الرابط بالستوري والبايو.')}>
      <div className="mk-qr"><div className="mk-qr-code" role="img" aria-label={tt('QR code that joins the offers list', 'كود الاشتراك بالعروض')} dangerouslySetInnerHTML={{ __html: qr }} /><div>
        <div className="wa-copy mk-copy"><code dir="ltr">{link}</code><button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={() => void copy()}>{copied ? <Check size={14} /> : <Copy size={14} />} {copied ? tt('Copied', 'تم النسخ') : tt('Copy', 'نسخ')}</button></div>
        <a className="admin-btn admin-btn-primary" href="/api/admin/marketing/qr" download="ur-whatsapp-offers.png"><Download size={15} /> {tt('Download for printing', 'نزّله للطباعة')}</a></div></div>
    </Section>}
    <Section icon={UserX} title={tt('Stopping', 'إيقاف العروض')} text={tt('Anyone can stop at any time by pressing the button under the offer or writing “ايقاف العروض”. Their order messages continue.', 'أي شخص يوقفها بأي وقت بالزر اللي تحت العرض، أو يكتب «ايقاف العروض». رسائل طلباته تبقى توصله.')}>{null}</Section>
  </>;
}
/** Marketing → Customer groups: who the buyers are and how many in each group agreed. */
export function MarketingCustomers({ groups: g }: { groups: AudienceGroups }) {
  const { language } = useLanguage(), ar = language === 'ar', tt = (en: string, a: string) => (ar ? a : en);
  const group = (icon: LucideIcon, title: string, text: string, rows: AudienceGroups['recency']) => <Section icon={icon} title={title} text={text}>{!g.buyers ? <p className="admin-empty">{tt('No buyers yet.', 'بعد ماكو مشترين.')}</p> : <ul className="mk-bars">{rows.map(r => <li key={r.key}><span>{ar ? r.ar : r.en}</span><i><em style={{ width: `${(r.n / g.buyers) * 100}%` }} /></i><b>{fmt(r.n)}</b><small>{tt(`${fmt(r.agreed)} agreed`, `${fmt(r.agreed)} وافقوا`)}</small></li>)}</ul>}</Section>;
  return <div className="mks-two">
    {group(CalendarDays, tt('Last purchase', 'آخر شراء'), tt('How long since they last bought.', 'شكد صار على آخر طلب إلهم.'), g.recency)}
    {group(Repeat, tt('Coming back', 'الرجوع للشراء'), tt('Once, or more than once.', 'مرة وحدة، أو أكثر من مرة.'), g.loyalty)}
    {group(ShoppingBag, tt('What they bought', 'شنو اشتروا'), tt('One person can be in two groups.', 'الشخص ممكن يطلع بأكثر من مجموعة.'), g.categories)}
    {group(MapPin, tt('Governorates', 'المحافظات'), tt('The eight with the most buyers.', 'أكثر ثمان محافظات بيها مشترين.'), g.places)}
  </div>;
}
