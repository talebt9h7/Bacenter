'use client';
import Link from '@/components/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { BadgePercent, Lightbulb, Megaphone, UserCheck, UsersRound } from 'lucide-react';
import { useLanguage } from '@/components/language-provider';
import type { Mode } from '@/lib/whatsapp/config';
import './whatsapp.css';
import './marketing.css';
import './marketing-nasaq.css';

const MENU = [
  { href: '/admin/marketing', ar: 'الحملات', en: 'Campaigns', short: ['الحملات', 'Campaigns'], icon: Megaphone }, { href: '/admin/marketing/ideas', ar: 'أفكار جاهزة', en: 'Ready ideas', short: ['أفكار', 'Ideas'], icon: Lightbulb },
  { href: '/admin/marketing/audience', ar: 'الموافقات', en: 'Permission', short: ['الموافقات', 'Permission'], icon: UserCheck }, { href: '/admin/marketing/customers', ar: 'مجموعات الزباين', en: 'Customer groups', short: ['الزباين', 'Customers'], icon: UsersRound },
  { href: '/admin/marketing/store', ar: 'العروض ومصدر الطلبات', en: 'Offers & order sources', short: ['العروض', 'Offers'], icon: BadgePercent },
];
/** The frame of the marketing section, laid out like Nasaq's settings: a header strip, a menu at the side, one topic at a time. */
export function MarketingShell({ connected, mode, children }: { connected: boolean; mode: Mode; children: ReactNode }) {
  const { language } = useLanguage(), ar = language === 'ar', tt = (en: string, a: string) => (ar ? a : en), path = usePathname(), inside = path.startsWith('/admin/marketing/campaigns/');
  const [tone, state] = !connected ? ['off', tt('Number not connected', 'الرقم ما مربوط')] : mode === 'live' ? ['on', tt('WhatsApp is live', 'واتساب شغّال')] : mode === 'test' ? ['test', tt('Test mode', 'وضع التجربة')] : ['off', tt('WhatsApp is off', 'واتساب مطفي')];
  return <main className="admin-page dash mk-page"><div className="mks">
    <header className="mks-strip"><span className="mks-pulse" aria-hidden="true"><Megaphone size={15} /></span><div>{inside ? <p className="mks-strip-title">{tt('Marketing centre', 'مركز التسويق')}</p> : <h1 className="mks-strip-title">{tt('Marketing centre', 'مركز التسويق')}</h1>}<p>{tt('WhatsApp campaigns, permission and results', 'حملات واتساب، موافقات الزباين، والنتائج')}</p></div>
      <Link href="/admin/whatsapp/setup" className={`mks-state is-${tone}`}><i aria-hidden="true" />{state}</Link></header>
    {inside ? children : <div className="mks-split">
      <nav className="mks-menu" aria-label={tt('Marketing pages', 'أقسام التسويق')}>{MENU.map(m => { const on = path === m.href; return <Link key={m.href} href={m.href} className={on ? 'is-on' : ''} aria-current={on ? 'page' : undefined}><m.icon size={18} aria-hidden="true" /><span className="is-long">{ar ? m.ar : m.en}</span><span className="is-short">{m.short[ar ? 0 : 1]}</span></Link>; })}</nav>
      <div className="mks-body" key={path}>{children}</div>
    </div>}
  </div></main>;
}
