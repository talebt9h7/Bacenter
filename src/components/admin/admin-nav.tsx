'use client';
import { ThemeButton, ThemeSwitch, useAdminTheme } from './theme-toggle';
import Link from '@/components/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CommandPalette, type PaletteLink } from './command-palette';
import type { AdminActor, AdminSection } from '@/lib/admin-auth';
import { useLanguage } from '@/components/language-provider';
import { adminT, type AppLanguage } from '@/lib/i18n';
import { Boxes, ExternalLink, FileText, Images, LayoutDashboard, LogOut, Menu, MessageCircle, MessageSquare, Package, Settings, ShoppingCart, Tag, Truck, Users, X, BarChart3, CircleDollarSign, UserCog, ShieldCheck, PlayCircle, TrendingUp, WalletCards, MapPin, Megaphone, Percent, Bell, BellRing, Gift, Store, Star, CreditCard, Search, ChevronDown, Wallet } from 'lucide-react';

const groups = [
  { title: 'Overview', links: [{ href: '/admin', label: 'Dashboard', icon: LayoutDashboard, exact: true }, { href: '/admin/reports', label: 'Reports', icon: BarChart3 }] },
  { title: 'Sales', links: [{ href: '/admin/orders', label: 'Orders', icon: ShoppingCart }, { href: '/admin/customers', label: 'Customers', icon: Users }, { href: '/admin/wholesale', label: 'Wholesale', icon: Store }, { href: '/admin/stock-alerts', label: 'Back-in-stock requests', icon: BellRing }, { href: '/admin/whatsapp', label: 'WhatsApp', icon: MessageCircle }, { href: '/admin/messages', label: 'Inbox', icon: MessageSquare }, { href: '/admin/reviews', label: 'Reviews', icon: Star }] },
  { title: 'Marketing', links: [{ href: '/admin/marketing', label: 'Campaigns & audience', icon: Megaphone }, { href: '/admin/promotions', label: 'Offers & Sales', icon: Percent }, { href: '/admin/bundles', label: 'Bundles', icon: Gift }, { href: '/admin/coupons', label: 'Coupons', icon: Tag }] },
  { title: 'Catalog', links: [{ href: '/admin/products', label: 'Products', icon: Package }, { href: '/admin/categories', label: 'Categories', icon: Tag }, { href: '/admin/collections', label: 'Collections', icon: Images }, { href: '/admin/inventory', label: 'Inventory', icon: Boxes }, { href: '/admin/purchases', label: 'Purchases & Suppliers', icon: ShoppingCart }] },
  { title: 'Finance', links: [{ href: '/admin/revenue', label: 'Revenue', icon: CircleDollarSign }, { href: '/admin/profit', label: 'Profit', icon: TrendingUp }, { href: '/admin/finance', label: 'Expenses', icon: WalletCards }, { href: '/admin/accounts', label: 'Accounts', icon: Wallet }] },
  { title: 'Storefront', links: [{ href: '/admin/homepage', label: 'Homepage', icon: LayoutDashboard }, { href: '/admin/sections', label: 'Sections', icon: Images }, { href: '/admin/banners', label: 'Banners', icon: Images }, { href: '/admin/videos', label: 'Video Stories', icon: PlayCircle }, { href: '/admin/content', label: 'Content', icon: FileText }, { href: '/admin/navigation', label: 'Header & Navigation', icon: Menu }, { href: '/admin/footer', label: 'Footer', icon: FileText }, { href: '/admin/media', label: 'Media Library', icon: Images }, { href: '/admin/stores', label: 'Stores & stockists', icon: MapPin }, { href: '/admin/seo', label: 'SEO', icon: ShieldCheck }, { href: '/admin/redirects', label: 'URL Redirects', icon: ExternalLink }] },
  { title: 'Configuration', links: [{ href: '/admin/settings', label: 'Settings', icon: Settings }, { href: '/admin/shipping', label: 'Delivery · Iraq', icon: Truck }, { href: '/admin/payments', label: 'Electronic payments', icon: CreditCard }, { href: '/admin/integrations', label: 'Notifications & tracking', icon: Bell }, { href: '/admin/team', label: 'Team & Permissions', icon: UserCog }, { href: '/admin/activity', label: 'Activity Log', icon: FileText }, { href: '/admin/backup', label: 'Backup & Restore', icon: ShieldCheck }] },
];
const pathSections: Record<string, AdminSection> = {
  '/admin/reports':'finance','/admin/orders':'sales','/admin/customers':'sales','/admin/coupons':'sales','/admin/marketing':'sales','/admin/promotions':'sales','/admin/bundles':'catalog','/admin/wholesale':'sales','/admin/reviews':'sales','/admin/stock-alerts':'sales','/admin/whatsapp':'sales',
  '/admin/products':'catalog','/admin/categories':'catalog','/admin/collections':'catalog','/admin/inventory':'catalog','/admin/purchases':'catalog',
  '/admin/homepage':'storefront','/admin/sections':'storefront','/admin/media':'storefront','/admin/navigation':'storefront','/admin/footer':'storefront','/admin/banners':'storefront','/admin/content':'storefront','/admin/videos':'storefront','/admin/messages':'storefront','/admin/stores':'storefront',
  '/admin/accounts':'finance','/admin/revenue':'finance','/admin/profit':'finance','/admin/finance':'finance','/admin/shipping':'configuration','/admin/settings':'configuration','/admin/integrations':'configuration','/admin/payments':'configuration','/admin/team':'team','/admin/activity':'configuration','/admin/seo':'configuration','/admin/redirects':'configuration','/admin/backup':'configuration',
};
function canViewPath(actor: AdminActor, href: string) {
  if (href === '/admin/backup') return actor.type === 'owner';
  if (actor.type === 'owner') return true;
  const section = pathSections[href];
  return !section || !!actor.permissions[section]?.view;
}
/**
 * Sidebar link. The page's data is fetched as soon as the pointer reaches it (or a finger touches it), so the
 * click usually opens a page that is already here; nothing is fetched for links nobody goes near.
 */
function NavLink({ href, active, onGo, children }: { href: string; active: boolean; onGo: (href: string) => void; children: ReactNode }) {
  const [near, setNear] = useState(false);
  const warm = () => setNear(true);
  return <Link href={href} prefetch={near && !active ? true : false} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined} onPointerEnter={warm} onTouchStart={warm} onFocus={warm} onClick={event => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey) onGo(href); }}>{children}</Link>;
}

export function AdminNav({ actor }: { actor: AdminActor }) {
  const { language, setLanguage } = useLanguage();
  const ar = language === 'ar';
  const pathname = usePathname();
  // The row clicked lights up at once and a thin bar runs until the new page is in.
  const [target, setTarget] = useState<{ href: string; from: string } | null>(null);
  const moving = !!target && target.from === pathname && target.href !== pathname;
  const current = moving ? target.href : pathname;
  const go = (href: string) => { setTarget({ href, from: pathname }); setOpen(false); };
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Sidebar groups the owner folded away, remembered on this device. The group holding the open page always shows.
  const [collapsed, setCollapsed] = useState<string[]>([]);
  useEffect(() => {
    const frame = requestAnimationFrame(() => { try { const saved = JSON.parse(localStorage.getItem('ur-admin-nav-collapsed') || '[]'); if (Array.isArray(saved)) setCollapsed(saved.filter(x => typeof x === 'string')); } catch { /* storage blocked */ } });
    return () => cancelAnimationFrame(frame);
  }, []);
  // Keep the open page's link in view inside the (long) sidebar.
  useEffect(() => {
    const frame = requestAnimationFrame(() => document.querySelector<HTMLElement>('.admin-sidebar nav a.active')?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [pathname]);
  function toggleGroup(title: string) {
    setCollapsed(list => { const next = list.includes(title) ? list.filter(x => x !== title) : [...list, title]; try { localStorage.setItem('ur-admin-nav-collapsed', JSON.stringify(next)); } catch { /* storage blocked */ } return next; });
  }
  // Live counts for the badges next to the links (new orders, open messages, reviews, low stock).
  const [pulse, setPulse] = useState<{ whatsapp: number; pendingOrders: number; openMessages: number; pendingReviews: number; stockAlerts: number; lowStock: number } | null>(null);
  const lastPulse = useRef(0);
  useEffect(() => {
    let alive = true;
    const load = () => { if (document.hidden || Date.now() - lastPulse.current < 15000) return; lastPulse.current = Date.now(); fetch('/api/admin/pulse', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => { if (alive && d) setPulse(d); }).catch(() => {}); };
    load();
    const timer = window.setInterval(load, 60000);
    document.addEventListener('visibilitychange', load);
    return () => { alive = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', load); };
  }, [pathname]);
  // The WhatsApp badge follows the chats at once instead of waiting for the next count.
  useEffect(() => { const on = (e: Event) => { const n = (e as CustomEvent<{ unread: number }>).detail.unread; setPulse(p => p && p.whatsapp !== n ? { ...p, whatsapp: n } : p); }; window.addEventListener('ur-wa-live', on); return () => window.removeEventListener('ur-wa-live', on); }, []);
  async function logout() { await fetch('/api/admin/login', { method: 'DELETE' }); router.replace('/admin/login'); router.refresh(); }
  const tr = (label: string) => adminT(label as keyof typeof import('@/lib/i18n').adminTranslations, language as AppLanguage);
  const badges: Record<string, { n: number; tone: string; title: string }> = pulse ? {
    '/admin/orders': { n: pulse.pendingOrders, tone: 'hot', title: language === 'ar' ? 'طلبات بانتظار التأكيد' : 'Orders awaiting confirmation' },
    '/admin/whatsapp': { n: pulse.whatsapp, tone: 'hot', title: language === 'ar' ? 'محادثات ما انقرت' : 'Unread chats' },
    '/admin/messages': { n: pulse.openMessages, tone: 'hot', title: language === 'ar' ? 'رسائل مفتوحة' : 'Open messages' },
    '/admin/stock-alerts': { n: pulse.stockAlerts, tone: 'hot', title: language === 'ar' ? 'زباين ينتظرون قطعة نافدة' : 'Shoppers waiting for a sold-out piece' },
    '/admin/reviews': { n: pulse.pendingReviews, tone: '', title: language === 'ar' ? 'تقييمات بانتظار المراجعة' : 'Reviews awaiting approval' },
    '/admin/inventory': { n: pulse.lowStock, tone: 'warn', title: language === 'ar' ? 'ألوان مخزونها منخفض' : 'Variants low on stock' },
  } : {};
  const theme = useAdminTheme();
  const paletteLinks: PaletteLink[] = groups.flatMap(group => group.links.filter(link => canViewPath(actor, link.href)).map(link => ({ href: link.href, label: tr(link.label), group: tr(group.title), icon: link.icon })));
  return <>
    {moving && <div className="admin-progress" role="progressbar" aria-label={ar ? 'جاري الفتح' : 'Loading'} />}
    <header className="admin-topbar"><button className="admin-icon-btn" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(!open)}>{open ? <X size={22} /> : <Menu size={22} />}</button><Link href="/admin" className="admin-brand"><img src="/images/UR-logo.svg" alt="UR" width="64" height="38" /><span>Admin</span></Link><button className="admin-icon-btn admin-search-btn" aria-label={language === 'ar' ? 'بحث' : 'Search'} onClick={() => setSearchOpen(true)}><Search size={20} /></button><div className="admin-language-switcher" role="group" aria-label="Language"><button type="button" className={language === 'en' ? 'active' : ''} onClick={() => setLanguage('en')}>EN</button><button type="button" className={language === 'ar' ? 'active' : ''} onClick={() => setLanguage('ar')}>ع</button></div><ThemeButton ar={language === 'ar'} theme={theme} /><button className="admin-icon-btn" aria-label="Sign out" onClick={logout}><LogOut size={19} /></button></header>
    <aside className={`admin-sidebar ${open ? 'open' : ''}`}>
      <div className="admin-sidebar-top">
        <Link href="/admin" prefetch={false} className="admin-brand" onClick={() => go('/admin')}><img src="/images/UR-logo.svg" alt="UR" width="74" height="44" /><span>Admin</span></Link>
        <button type="button" className="admin-sidebar-search" onClick={() => { setSearchOpen(true); setOpen(false); }}><Search size={16} /><span>{ar ? 'بحث سريع…' : 'Quick search…'}</span><kbd>Ctrl K</kbd></button>
      </div>
      <nav aria-label="Admin navigation">{groups.filter(group => group.links.some(link => canViewPath(actor, link.href))).map(group => {
        const visible = group.links.filter(link => canViewPath(actor, link.href));
        const isActive = (link: (typeof visible)[number]) => 'exact' in link && link.exact ? current === link.href : current.startsWith(link.href);
        const folded = collapsed.includes(group.title) && !visible.some(isActive);
        const count = visible.reduce((n, link) => n + (badges[link.href]?.n ?? 0), 0);
        return <div key={group.title} className={`admin-nav-group${folded ? ' folded' : ''}`}>
          <button type="button" className="admin-nav-group-head" aria-expanded={!folded} onClick={() => toggleGroup(group.title)}><span>{tr(group.title)}</span>{folded && count ? <b className="admin-nav-badge hot">{count > 99 ? '99+' : count}</b> : null}<ChevronDown size={14} strokeWidth={1.8} /></button>
          {!folded && visible.map(link => { const badge = badges[link.href]; return <NavLink key={link.href} href={link.href} active={isActive(link)} onGo={go}><link.icon size={18} strokeWidth={1.7} /><span className="admin-nav-label">{tr(link.label)}</span>{badge?.n ? <b className={`admin-nav-badge ${badge.tone}`} title={badge.title}>{badge.n > 99 ? '99+' : badge.n}</b> : null}</NavLink>; })}
        </div>;
      })}</nav>
      <div className="admin-sidebar-bottom">
        <div className="admin-sidebar-switches">
          <ThemeSwitch ar={ar} theme={theme} />
          <div className="admin-language-switcher sidebar-language-switcher" role="group" aria-label="Language / اللغة"><button type="button" lang="en" aria-label="English" className={language === 'en' ? 'active' : ''} onClick={() => setLanguage('en')}>EN</button><button type="button" lang="ar" aria-label="العربية" className={ar ? 'active' : ''} onClick={() => setLanguage('ar')}>ع</button></div>
        </div>
        <div className="admin-sidebar-exits"><a href="/" target="_blank" rel="noreferrer"><ExternalLink size={16} /> {tr('View storefront')}</a><button type="button" onClick={logout}><LogOut size={16} /> {tr('Sign out')}</button></div>
      </div>
    </aside>
    {open && <div className="admin-sidebar-backdrop" onClick={() => setOpen(false)} />}
    <CommandPalette links={paletteLinks} ar={language === 'ar'} open={searchOpen} onOpenChange={setSearchOpen} />
  </>;
}
