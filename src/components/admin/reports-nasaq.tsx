'use client';

/**
 * Admin → Reports, built the way Nasaq's reports work: one scrolling page, a toolbar with
 * this month / this year / all time, current and previous month, a year picker, Excel and PDF
 * export; a row of six figure cards; then chart cards (area, line, bars, donut), ranked
 * progress cards and short lists. Nasaq's blue is UR brown here.
 */
import Link from '@/components/link';
import { useRouter } from 'next/navigation';
import { AlertTriangle, BadgeDollarSign, Boxes, Clock, MapPin, Package, PieChart as PieIcon, Printer, Receipt, ShoppingBag, ShoppingCart, Target, Users, Wallet, Zap } from 'lucide-react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ReportsData } from '@/lib/reports-data';
import type { MoneyPlace } from '@/lib/collection';
import { AccountsTabs } from './accounts-views';
import { useEffect, useRef, useState } from 'react';
import { Num, PeriodSwitch, useGlassMotion } from './dash-glass';
import { OrdersReport } from './orders-report';
import './reports-nasaq.css';

// One colour family, as on the dashboard: UR orange in shades, with greys for comparisons and costs.
const BROWN = '#ef7342', BROWN_L = '#f7c9ae', GREEN = '#b9481f', RED = '#8e8e93', AMBER = '#f39a6c', BLUE = '#d65a2a', VIOLET = '#f6b08a', PINK = '#c7c7cc', SLATE = '#d1d1d6';
const PALETTE = ['#ef7342', '#f39a6c', '#f7c9ae', '#b9481f', '#d65a2a', '#fad8c4', '#aeaeb2', '#d1d1d6'];
const GRID = 'rgba(0,0,0,.06)', AXIS = '#8e8e93';
const TIP = { background: 'var(--s-card)', border: '1px solid var(--s-line)', borderRadius: 14, boxShadow: '0 10px 24px -10px rgba(0,0,0,.25)', backdropFilter: 'blur(16px)', fontFamily: 'var(--ap-font)', fontSize: 12 };

const SOURCE_AR: Record<string, string> = { website: 'الموقع', instagram: 'إنستغرام', whatsapp: 'واتساب', facebook: 'فيسبوك', phone: 'هاتف', store: 'المتجر', other: 'أخرى', tiktok: 'تيك توك', manual: 'يدوي', wholesale: 'جملة' };
const CATEGORY_AR: Record<string, string> = { handbag: 'حقائب يد', handbags: 'حقائب يد', 'phone-cases': 'كفرات موبايل', 'card-holders': 'حاملات بطاقات', belts: 'أحزمة', wallets: 'محافظ', backpacks: 'حقائب ظهر', bags: 'حقائب', accessories: 'أكسسوار' };
const STATUS_AR: Record<string, string> = { pending: 'قيد الانتظار', confirmed: 'مؤكد', processing: 'قيد التجهيز', shipped: 'تم الشحن', delivered: 'تم التوصيل', cancelled: 'ملغي', returned: 'مرتجع' };
const STATUS_COLOR: Record<string, string> = { delivered: GREEN, shipped: VIOLET, processing: BLUE, confirmed: BROWN_L, pending: AMBER, returned: PINK, cancelled: RED };
const PAY_AR: Record<string, string> = { cash: 'نقداً', bank_transfer: 'تحويل بنكي', electronic: 'دفع إلكتروني', cod: 'عند الاستلام', credit: 'آجل' };
const PAY_STATUS_AR: Record<string, string> = { paid: 'مدفوع', unpaid: 'غير مدفوع', partial: 'مدفوع جزئياً', refunded: 'مسترجع' };
const EXPENSE_AR: Record<string, string> = { marketing: 'تسويق', advertising: 'إعلانات', packaging: 'تغليف', salary: 'رواتب', rent: 'إيجار', software: 'برامج', delivery: 'توصيل', photography: 'تصوير', operations: 'تشغيل', other: 'أخرى' };
const MONTHS_AR = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];

const num = (n: number) => Math.round(n).toLocaleString('en-US');
const iqd = (n: number) => `${num(n)} د.ع`;
const k = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M` : Math.abs(n) >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

function Card({ children, className, delay = 0, style }: { children: React.ReactNode; className?: string; delay?: number; style?: React.CSSProperties }) {
  return <div className={cx('nq-card', className)} style={{ animationDelay: `${Math.min(delay, 0.2)}s`, ...style }}>{children}</div>;
}
function Badge({ children, variant = 'default', className }: { children: React.ReactNode; variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'neutral'; className?: string }) {
  return <span className={cx('nq-badge', variant, className)}>{children}</span>;
}
function Head({ icon, tone = 'brown', title, sub, children }: { icon: React.ReactNode; tone?: string; title: string; sub?: string; children?: React.ReactNode }) {
  return <div className="nq-head"><div className="nq-head-title"><div className={cx('nq-tile', tone)}>{icon}</div><div><h3>{title}</h3>{sub && <p>{sub}</p>}</div></div>{children}</div>;
}
/** The report's order: what needs action first, then sales, profit, money, orders, stock and customers. */
const SECTIONS = [['r-summary', 'الملخص'], ['r-late', 'المتابعة'], ['r-sales', 'المبيعات'], ['r-profit', 'الربح والمصاريف'], ['r-money', 'التحصيل'], ['r-orders', 'تقرير الطلبات'], ['r-products', 'المنتجات والمخزون'], ['r-customers', 'الزبائن والمحافظات']] as const;
function SectionTitle({ id, title, sub }: { id: string; title: string; sub: string }) {
  return <div className="nq-section" id={id}><h2>{title}</h2><p>{sub}</p></div>;
}
/** Rounds the top of a chart up to a clean figure. */
function niceTop(max: number) {
  const step = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / (step / 2)) * (step / 2);
}
/** Change against the same-length period before, as Nasaq's small card notes. */
function vs(current: number, previous: number) {
  if (!previous) return '—';
  const d = (current - previous) / Math.abs(previous);
  return `${d >= 0 ? '+' : ''}${Math.round(d * 100)}% عن الفترة السابقة`;
}

export function ReportsNasaq({ data, finance, today }: { data: ReportsData; finance: boolean; today: string }) {
  const router = useRouter();
  const root = useRef<HTMLElement>(null);
  const [pending, setPending] = useState(false);
  useGlassMotion(root, `${data.fromDay}-${data.toDay}`);
  // Links from the money pages open the report at their own section (?section=profit).
  useEffect(() => {
    const section = new URLSearchParams(window.location.search).get('section');
    const target = section && document.getElementById(({ inventory: 'r-products', delivery: 'r-late', discounts: 'r-sales', overview: 'r-summary' } as Record<string, string>)[section] ?? `r-${section}`);
    if (target && section !== 'overview') target.scrollIntoView({ block: 'start' });
  }, []);
  const m = data.money, p = data.moneyPrevious;
  const net = m.profit - data.expenses.current;
  const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevMonthDate = new Date(Date.UTC(year, month - 2, 1));
  const prevMonth = `${prevMonthDate.getUTCFullYear()}-${String(prevMonthDate.getUTCMonth() + 1).padStart(2, '0')}`;
  const prevMonthEnd = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const ranges = {
    today: `from=${today}&to=${today}`,
    yesterday: `from=${yesterday}&to=${yesterday}`,
    month: `from=${monthStart}&to=${today}`,
    prevMonth: `from=${prevMonth}-01&to=${prevMonthEnd}`,
    year: `from=${year}-01-01&to=${today}`,
    all: `from=2023-01-01&to=${today}`,
  };
  const active = data.fromDay === today && data.toDay === today ? 'today'
    : data.fromDay === yesterday && data.toDay === yesterday ? 'yesterday'
    : data.fromDay === monthStart && data.toDay === today ? 'month'
    : data.fromDay === `${prevMonth}-01` && data.toDay === prevMonthEnd ? 'prevMonth'
    : data.fromDay === `${year}-01-01` && data.toDay === today ? 'year'
    : data.fromDay === '2023-01-01' ? 'all' : 'custom';
  const shownYear = Number(data.fromDay.slice(0, 4));
  const go = (q: string) => router.push(`/admin/reports?${q}`, { scroll: false });
  const qs = `from=${data.fromDay}&to=${data.toDay}`;
  const singleDay = data.fromDay === data.toDay;
  const rangeLabel = active === 'today' ? 'اليوم' : active === 'yesterday' ? 'أمس' : singleDay ? `يوم ${data.fromDay}` : active === 'month' ? 'الشهر' : active === 'prevMonth' ? 'الشهر السابق' : active === 'year' ? 'العام' : active === 'all' ? 'كل الأوقات' : 'الفترة';
  const monthly = data.byMonth;
  const label = (key: string) => key.length === 7 ? MONTHS_AR[Number(key.slice(5)) - 1] : `${Number(key.slice(8))}/${Number(key.slice(5, 7))}`;

  // Sales trend (Nasaq: team productivity area chart).
  const trend = data.series.map(s => ({ name: label(s.key), revenue: s.revenue, profit: s.profit, previous: s.previousRevenue }));
  // The scale follows this period, so one huge day in the previous one can't flatten the chart.
  const trendTop = niceTop(Math.max(...trend.map(t => t.revenue), 0) || Math.max(...trend.map(t => t.previous), 1));
  // Channels ranked (Nasaq: department efficiency).
  const channelTotal = data.bySource.reduce((s, r) => s + r.revenue, 0) || 1;
  const channels = [...data.bySource].sort((a, b) => b.revenue - a.revenue).slice(0, 8);
  // Where the money of these sales is now.
  const c = data.collection;
  const PLACE: [MoneyPlace, string, string, string?][] = [
    ['received', 'وصلك', GREEN], ['courier', 'عند شركة التوصيل', BROWN], ['credit', 'آجل على زبائن الجملة', BROWN_L],
    ['transfer', 'بانتظار التحويل', AMBER], ['review', 'فرق بكشف الشركة', RED, 'يحتاج قرارك من صفحة الكشف'],
  ];
  const places = PLACE.map(([key, label, color, note]) => ({ key, label, color, note, ...c.places[key] })).filter(x => x.key === 'received' || x.key === 'courier' || x.amount !== 0);
  // The profit statement: each line comes off the one above, and the last one is the net profit card.
  const statement: { label: string; value: number; kind?: 'minus' | 'sum' | 'result'; note?: string }[] = [
    { label: 'إيراد المنتجات', value: m.revenue, note: m.discounts ? `بعد خصومات ${num(m.discounts)}` : undefined },
    { label: 'تكلفة البضاعة', value: m.cogs, kind: 'minus' },
    ...(m.unknownCostRevenue ? [{ label: 'مبيعات بدون كلفة مسجلة', value: m.unknownCostRevenue, kind: 'minus' as const, note: `${m.unknownCostUnits} قطعة، ربحها ما ينحسب` }] : []),
    { label: 'توصيل على حسابي', value: m.deliveryCost, kind: 'minus', note: `${m.freeDeliveryOrders} طلب توصيله مجاني` },
    { label: 'عمولة القاصة', value: m.gatewayFees, kind: 'minus' },
    { label: 'إجمالي الربح', value: m.profit, kind: 'sum', note: `${pct(m.margin)} من الإيراد` },
    { label: 'المصاريف التشغيلية', value: data.expenses.current, kind: 'minus' },
    { label: 'صافي الربح', value: net, kind: 'result' },
  ];
  const profitDonut = [
    { name: 'تكلفة البضاعة', value: m.cogs, color: BROWN_L },
    { name: 'توصيل وعمولات', value: m.deliveryCost + m.gatewayFees, color: AMBER },
    { name: 'المصاريف', value: data.expenses.current, color: RED },
    { name: 'صافي الربح', value: Math.max(0, net), color: GREEN },
  ].filter(d => d.value > 0);
  // Products: sold vs returned (Nasaq: required vs completed).
  const productBars = data.productTable.filter(r => r.units).slice(0, 8).map(r => ({ name: r.nameAr.length > 14 ? `${r.nameAr.slice(0, 13)}…` : r.nameAr, sold: r.units, returned: r.returnedUnits }));
  const reorder = data.inventory.reorder.slice(0, 4);
  // Status / payment / category donuts.
  const statusPie = Object.entries(data.statusCounts).filter(([, v]) => v > 0).map(([key, v]) => ({ name: STATUS_AR[key] ?? key, value: v as number, color: STATUS_COLOR[key] ?? SLATE }));
  const categoryBars = data.categoryTable.filter(c => c.revenue).map(c => ({ name: CATEGORY_AR[c.key] ?? c.key, revenue: c.revenue, units: c.units }));
  const late = data.late;
  const finished = data.statusCounts.delivered + data.statusCounts.cancelled + data.statusCounts.returned;
  const baghdadDay = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
  const previousLabel = `${baghdadDay(data.previousFrom)} – ${baghdadDay(data.previousTo)}`;
  const govs = [...data.governorates].sort((a, b) => b.orders - a.orders).slice(0, 8).map(g => ({ name: g.nameAr, orders: g.orders, delivered: g.delivered }));

  return <main ref={root} className={`admin-page nq-reports gl-reports ${pending ? 'is-pending' : ''}`} dir="rtl">
    <AccountsTabs />
    {/* Header: title, one compact period switch, export */}
    <div className="nq-top gl-top">
      <div className="gl-hello"><span className="gl-date"><i className="gl-live" /><bdi dir="ltr">{singleDay ? data.fromDay : `${data.fromDay} – ${data.toDay}`}</bdi></span><h1>التقارير</h1></div>
      <div className="gl-top-actions">
        <PeriodSwitch lang="ar" base="/admin/reports" onPending={setPending} today={today} fromDay={data.fromDay} toDay={data.toDay} active={active} custom={active === 'custom'} items={[
          { key: 'today', label: 'اليوم', href: `/admin/reports?${ranges.today}` },
          { key: 'yesterday', label: 'أمس', href: `/admin/reports?${ranges.yesterday}` },
          { key: 'month', label: 'الشهر', href: `/admin/reports?${ranges.month}` },
          { key: 'prevMonth', label: 'الشهر السابق', href: `/admin/reports?${ranges.prevMonth}` },
          { key: 'year', label: 'السنة', href: `/admin/reports?${ranges.year}` },
          { key: 'all', label: 'الكل', href: `/admin/reports?${ranges.all}` },
        ]}>
          <div className="gl-years">{Array.from({ length: 5 }, (_, i) => year - 4 + i).map(y => <button key={y} type="button" className={`gl-chip ${shownYear === y && active === 'custom' ? 'on' : ''}`} onClick={() => go(`from=${y}-01-01&to=${y === year ? today : `${y}-12-31`}`)}>{y}</button>)}</div>
        </PeriodSwitch>
        {finance && <a className="gl-btn" href={`/api/admin/reports/export?${qs}`}><BadgeDollarSign size={16} />Excel</a>}
        <button type="button" className="gl-btn icon" title="تصدير PDF" aria-label="تصدير PDF" onClick={() => window.print()}><Printer size={16} /></button>
      </div>
    </div>

    <nav className="nq-jump" aria-label="أقسام التقرير">{SECTIONS.map(([id, title]) => <a key={id} href={`#${id}`}>{title}</a>)}</nav>

    {/* 1 · Summary. All money here is of orders delivered in the period. */}
    <div className="nq-stats" id="r-summary">
      <Card delay={0.05}>
        <div className="nq-stat-label"><BadgeDollarSign size={18} className="c-green" /><span>إيراد المنتجات</span></div>
        <div className="nq-stat-value c-green"><Num value={m.revenue} format="iqd" /> <small>د.ع</small></div>
        <div className="nq-stat-note">{vs(m.revenue, p.revenue)}</div>
      </Card>
      {finance ? <Card delay={0.1} className="tint-brown">
        <div className="nq-stat-label"><Wallet size={18} className="c-brown" /><span>صافي الربح</span></div>
        <div className={cx('nq-stat-value', net >= 0 ? 'c-brown' : 'c-red')}><Num value={net} format="iqd" /> <small>د.ع</small></div>
        <div className="nq-stat-note">بعد كل الكلف والمصاريف · {pct(m.revenue ? net / m.revenue : 0)} من الإيراد</div>
      </Card> : <Card delay={0.1}>
        <div className="nq-stat-label"><Receipt size={18} className="c-brown" /><span>متوسط الطلب</span></div>
        <div className="nq-stat-value"><Num value={m.averageOrder} format="iqd" /> <small>د.ع</small></div>
        <div className="nq-stat-note">{vs(m.averageOrder, p.averageOrder)}</div>
      </Card>}
      <Card delay={0.12} className="tint-green">
        <div className="nq-stat-label"><BadgeDollarSign size={18} className="c-green" /><span>وصلك من هاي المبيعات</span></div>
        <div className="nq-stat-value c-green"><Num value={c.received} format="iqd" /> <small>د.ع</small></div>
        <div className="nq-stat-note">{pct(c.ratio)} · باقي {iqd(c.remaining)}</div>
      </Card>
      <Card delay={0.14}>
        <div className="nq-stat-label"><ShoppingBag size={18} className="c-brown" /><span>طلبات مُسلّمة</span></div>
        <div className="nq-stat-value big"><Num value={m.orders} /></div>
        <div className="nq-stat-note">{num(m.units)} قطعة · {vs(m.orders, p.orders)}</div>
      </Card>
      <Card delay={0.15}>
        <div className="nq-stat-label"><Zap size={18} className="c-brown" /><span>نسبة التسليم</span></div>
        <div className="nq-stat-value big">{finished ? Math.round((data.statusCounts.delivered / finished) * 100) : 0}%</div>
        <div className="nq-stat-note">من {num(finished)} طلب انتهى (تسليم، إلغاء، إرجاع)</div>
      </Card>
      <Card delay={0.2}>
        <div className="nq-stat-label"><Clock size={18} className="c-blue" /><span>متوسط وقت التسليم</span></div>
        <div className="nq-stat-value big">{data.avgDeliveryDays ? data.avgDeliveryDays.toFixed(1) : '—'}</div>
        <div className="nq-stat-note">يوم</div>
      </Card>
    </div>
    <p className="nq-basis">الفلوس بالتقرير محسوبة على الطلبات المُسلّمة خلال الفترة، بتاريخ التسليم. تقرير الطلبات وحده يمشي على تاريخ الطلب.</p>

    <SectionTitle id="r-late" title="يحتاج متابعة" sub="الطلبات المتأخرة وحالة طلبات الفترة" />
    <div className="nq-row cols-3">
      <Card delay={0.1} className="span-2">
        <Head icon={<AlertTriangle size={18} />} title="الطلبات المتأخرة" sub="صار إلها يومين أو أكثر وبعدها ما انشحنت، من كل الفترات">{late.length > 0 && <Badge variant="danger">{late.length} طلب</Badge>}</Head>
        <div className="nq-stack">{late.length === 0 ? <div className="nq-empty">لا توجد طلبات متأخرة</div> : late.slice(0, 6).map((o, i) => (
          <Link key={o.id} href={`/admin/orders/${o.id}`} className="nq-late" style={{ animationDelay: `${0.45 + i * 0.05}s` }}>
            <div className="nq-late-icon"><AlertTriangle size={14} /></div>
            <div className="nq-late-body"><p>{o.name} · {o.reference}</p><span>{STATUS_AR[o.status] ?? o.status} · {iqd(o.revenue)}</span></div>
            <Badge variant="danger">{o.days} يوم تأخير</Badge>
          </Link>
        ))}</div>
      </Card>
      <Card delay={0.34}>
        <h3 className="nq-h3 mb">حالة طلبات الفترة</h3>
        <div className="nq-chart h260">{statusPie.length ? <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={statusPie} cx="50%" cy="45%" innerRadius={60} outerRadius={85} paddingAngle={4} dataKey="value">{statusPie.map(d => <Cell key={d.name} fill={d.color} aria-label={d.name} />)}</Pie>
            <Tooltip contentStyle={TIP} />
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          </PieChart>
        </ResponsiveContainer> : <div className="nq-empty">لا توجد طلبات</div>}</div>
      </Card>
    </div>
    <SectionTitle id="r-sales" title="المبيعات" sub="الطلبات المُسلّمة خلال الفترة" />
    <div className="nq-row cols-3">
      <Card delay={0.25} className="span-2 col">
        <div className="nq-head"><h3 className="nq-h3">تحليل المبيعات ({monthly ? 'شهرياً' : 'يومياً'})</h3>
          <div className="nq-keys"><span><i style={{ background: BROWN }} />الإيراد</span>{finance && <span><i style={{ background: GREEN }} />إجمالي الربح</span>}<span><i style={{ background: SLATE }} />الفترة السابقة</span></div></div>
        <div className="nq-chart h300 grow"><ResponsiveContainer width="100%" height="100%">
          <AreaChart data={trend}><defs>
              <linearGradient id="rpg-rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ef7342" stopOpacity={0.3} /><stop offset="1" stopColor="#ef7342" stopOpacity={0} /></linearGradient>
              <linearGradient id="rpg-pro" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#b9481f" stopOpacity={0.16} /><stop offset="1" stopColor="#b9481f" stopOpacity={0} /></linearGradient>
              <pattern id="rp-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ef7342" /><rect width="2" height="6" fill="rgba(255,255,255,.22)" /></pattern>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis dataKey="name" stroke={AXIS} fontSize={10} tickLine={false} axisLine={false} />
            <YAxis stroke={AXIS} fontSize={12} tickLine={false} axisLine={false} tickFormatter={k} width={44} domain={[(min: number) => Math.min(0, min), trendTop]} allowDataOverflow />
            <Tooltip contentStyle={TIP} formatter={(v: number) => [iqd(v)]} />
            <Area name="الفترة السابقة" type="monotone" dataKey="previous" stroke="#aeaeb2" strokeDasharray="4 5" fill="none" />
            {finance && <Area name="إجمالي الربح" type="monotone" dataKey="profit" stroke={GREEN} strokeWidth={2} fill="url(#rpg-pro)" />}
            <Area name="الإيراد" type="monotone" dataKey="revenue" stroke={BROWN} strokeWidth={2.6} fill="url(#rpg-rev)" activeDot={{ r: 6, stroke: "#fff", strokeWidth: 3 }} />
          </AreaChart>
        </ResponsiveContainer></div>
      </Card>

      <Card delay={0.3} className="span-1">
        <Head icon={<Target size={18} />} title="المبيعات حسب المصدر" sub="حصة كل مصدر من إيراد المنتجات">
          {channels[0] && <span className="nq-best">الأفضل: {SOURCE_AR[channels[0].key] ?? channels[0].key}</span>}
        </Head>
        <div className="nq-stack">
          {channels.length === 0 ? <div className="nq-empty">لا توجد بيانات كافية لعرض القنوات</div> : channels.map((c, i) => {
            const share = Math.round((c.revenue / channelTotal) * 100), best = i === 0;
            return <div key={c.key} className={cx('nq-rank', best && 'best')}>
              <div className="nq-rank-top"><div><span className="nq-rank-no">{i + 1}</span><b>{SOURCE_AR[c.key] ?? c.key}</b></div><strong>{share}%</strong></div>
              <div className="nq-bar"><i style={{ width: `${share}%`, animationDelay: `${i * 0.06}s` }} /></div>
              <div className="nq-rank-foot"><span>{iqd(c.revenue)}</span><span>{c.orders} طلب</span></div>
            </div>;
          })}
        </div>
      </Card>
    </div>
    {categoryBars.length > 0 && <Card delay={0.35} className="border-brown">
      <Head icon={<Package size={20} />} title="مقارنة الإيراد حسب الصنف" sub={`الإيراد والقطع المباعة لكل صنف خلال ${rangeLabel}`} />
      <div className="nq-chart h300"><ResponsiveContainer width="100%" height="100%">
        <BarChart data={categoryBars} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}><defs><pattern id="rp-hatch-b" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ef7342" /><rect width="2" height="6" fill="rgba(255,255,255,.22)" /></pattern></defs>
          <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
          <XAxis reversed dataKey="name" stroke={AXIS} fontSize={12} />
          <YAxis orientation="right" stroke={AXIS} fontSize={12} tickFormatter={k} width={44} />
          <Tooltip cursor={{ fill: 'rgba(239,115,66,.06)' }} contentStyle={TIP} formatter={(v: number, n: string) => [n === 'الإيراد' ? iqd(v) : num(v), n]} />
          <Bar name="الإيراد" dataKey="revenue" fill="url(#rp-hatch-b)" radius={[10, 10, 4, 4]} maxBarSize={64} />
        </BarChart>
      </ResponsiveContainer></div>
    </Card>}
    {finance && <SectionTitle id="r-profit" title="الربح والمصاريف" sub="شلون وصلنا لصافي الربح" />}
    {finance && <div className="nq-row cols-3">
      <Card delay={0.2} className="span-2">
        <Head icon={<Wallet size={20} />} title="من الإيراد لصافي الربح" sub={`كل سطر ينطرح من اللي قبله، خلال ${rangeLabel}`} />
        <div className="nq-row cols-2 inner center">
          <dl className="nq-statement">
            {statement.map(row => <div key={row.label} className={row.kind}><dt>{row.label}{row.note && <small>{row.note}</small>}</dt><dd><bdi dir="ltr">{row.kind === 'minus' && row.value ? '−' : row.value < 0 ? '−' : ''}{num(Math.abs(row.value))}</bdi></dd></div>)}
          </dl>
          <div className="nq-chart h280"><ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={profitDonut} cx="50%" cy="45%" innerRadius={66} outerRadius={88} paddingAngle={3} dataKey="value">{profitDonut.map(d => <Cell key={d.name} fill={d.color} aria-label={d.name} />)}</Pie>
              <Tooltip contentStyle={TIP} formatter={(v: number) => [iqd(v)]} />
              <Legend iconType="circle" layout="horizontal" verticalAlign="bottom" align="center" wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer></div>
        </div>
      </Card>
      <Card delay={0.36} className="span-1">
        <Head icon={<Receipt size={18} />} tone="red" title="المصاريف حسب النوع" sub={`${iqd(data.expenses.current)} خلال ${rangeLabel}`} />
        <div className="nq-stack">{data.expenses.byCategory.length === 0 ? <div className="nq-empty">لا توجد مصاريف مسجلة</div> : data.expenses.byCategory.slice(0, 6).map((e, i) => {
          const share = data.expenses.current ? Math.round((e.value / data.expenses.current) * 100) : 0;
          return <div key={e.key} className="nq-mini"><div className="nq-rank-top"><b>{EXPENSE_AR[e.key] ?? e.key}</b><strong>{iqd(e.value)}</strong></div><div className="nq-bar thin red"><i style={{ width: `${share}%`, animationDelay: `${i * 0.06}s` }} /></div></div>;
        })}</div>
      </Card>
    </div>}
    <SectionTitle id="r-money" title="التحصيل" sub="اللي وصلك واللي بعده" />
    <div className="nq-row cols-3">
      <Card delay={0.2} className="span-2">
        <Head icon={<BadgeDollarSign size={20} />} tone="green" title="وين فلوس المبيعات" sub="حصتك بعد أجور شركة التوصيل وعمولة القاصة">
          <Badge variant="success" className="lg">وصلك {pct(c.ratio)}</Badge>
        </Head>
        {c.due === 0 ? <div className="nq-empty">لا توجد مبيعات مُسلّمة بالفترة</div> : <>
          <div className="nq-split" role="img" aria-label={places.map(x => `${x.label} ${iqd(x.amount)}`).join('، ')}>{places.filter(x => x.amount > 0).map(x => <i key={x.key} style={{ flexGrow: x.amount, background: x.color }} />)}</div>
          <dl className="nq-statement">
            {places.map(x => <div key={x.key}><dt><i className="nq-dot" style={{ background: x.color }} />{x.label}<small>{x.orders} طلب{x.note ? ` · ${x.note}` : ''}</small></dt><dd>{num(x.amount)}</dd></div>)}
            <div className="result"><dt>المجموع المستحق إلك</dt><dd>{num(c.due)}</dd></div>
          </dl>
          {c.overpaid > 0 && <p className="nq-warn"><AlertTriangle size={14} /> أكو فاتورة جملة مدفوع بيها {iqd(c.overpaid)} أكثر من مجموعها الحالي. الزيادة ما محسوبة هنا.</p>}
        </>}
      </Card>
      <Card delay={0.2}>
        <Head icon={<Receipt size={18} />} title="حسب طريقة الدفع" sub="المستحق والواصل من كل طريقة" />
        <div className="nq-stack">{c.methods.length === 0 ? <div className="nq-empty">لا توجد مدفوعات</div> : c.methods.map(r => { const share = r.due ? Math.round((r.received / r.due) * 100) : 0; return <div key={r.method} className="nq-rank">
          <div className="nq-rank-top"><b>{PAY_AR[r.method] ?? r.method}</b><strong>{iqd(r.due)}</strong></div>
          <div className="nq-bar"><i style={{ width: `${share}%` }} /></div>
          <div className="nq-rank-foot"><span>وصل {iqd(r.received)}</span><span>{r.orders} طلب</span></div>
        </div>; })}</div>
      </Card>
    </div>
    <div id="r-orders" className="nq-section"><OrdersReport report={data.ordersReport} finance={finance} rangeLabel={rangeLabel} singleDay={singleDay} /></div>
    <SectionTitle id="r-products" title="المنتجات والمخزون" sub="المباع والمرتجع، واللي لازم ينشترى" />
    <div className="nq-row cols-3">
      <Card className="span-2" delay={0.35}>
        <h3 className="nq-h3 mb">تحليل المنتجات: المباع vs المرتجع</h3>
        <div className="nq-chart h300">{productBars.length ? <ResponsiveContainer width="100%" height="100%">
          <BarChart data={productBars} margin={{ top: 20, right: 20, left: 10, bottom: 5 }}><defs><pattern id="rp-hatch-b" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ef7342" /><rect width="2" height="6" fill="rgba(255,255,255,.22)" /></pattern></defs>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis reversed dataKey="name" stroke={AXIS} fontSize={11} interval={0} />
            <YAxis orientation="right" stroke={AXIS} fontSize={12} width={36} allowDecimals={false} />
            <Tooltip cursor={{ fill: 'rgba(239,115,66,.06)' }} contentStyle={TIP} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar name="القطع المباعة" dataKey="sold" fill="url(#rp-hatch-b)" radius={[8, 8, 3, 3]} />
            <Bar name="القطع المرتجعة" dataKey="returned" fill={BROWN_L} radius={[8, 8, 3, 3]} />
          </BarChart>
        </ResponsiveContainer> : <div className="nq-empty">لا توجد مبيعات بالفترة</div>}</div>
      </Card>
      <div className="span-1 nq-side">
        <h3 className="nq-h3">فجوة المخزون</h3>
        {reorder.length === 0 ? <Card><div className="nq-empty">ماكو منتج ديبيع وقريب يخلص</div></Card> : reorder.map((v, i) => {
          const target = v.available + v.qty, percent = target ? Math.round((v.available / target) * 100) : 0;
          return <Card key={`${v.id}`} className="tight" delay={0.36 + i * 0.02}>
            <div className="nq-rank-top"><b>{v.productAr} · {v.colorAr}</b><Badge variant={percent >= 50 ? 'success' : 'warning'}>{percent}%</Badge></div>
            <div className="nq-rank-foot"><span>المطلوب شراؤه: {v.qty}</span><span>المتوفر: {v.available}</span></div>
            <div className="nq-bar"><i style={{ width: `${Math.min(100, percent)}%` }} /></div>
          </Card>;
        })}
        <Link href="/admin/purchases" className="nq-link">إنشاء طلب شراء</Link>
      </div>
    </div>
    <div className="nq-stats three">
      <Card delay={0.45}><div className="nq-stat-label"><Boxes size={18} className="c-brown" /><span>متاح للبيع</span></div><div className="nq-stat-value big"><Num value={data.inventory.available} /></div><div className="nq-stat-note">{num(data.inventory.onHand)} موجود · {num(data.inventory.reserved)} محجوز</div></Card>
      <Card delay={0.46}><div className="nq-stat-label"><AlertTriangle size={18} className="c-amber" /><span>ألوان منخفضة</span></div><div className="nq-stat-value big">{data.inventory.lowCount}</div><div className="nq-stat-note">أقل من {data.inventory.lowThreshold} قطع</div></Card>
      <Card delay={0.47}><div className="nq-stat-label"><ShoppingCart size={18} className="c-red" /><span>ألوان نافدة</span></div><div className="nq-stat-value big c-red">{data.inventory.soldOutCount}</div><div className="nq-stat-note">تحتاج إعادة طلب</div></Card>
    </div>
    <SectionTitle id="r-customers" title="الزبائن والمحافظات" sub="حسب تاريخ الطلب" />
    <div className="nq-row cols-3">
      <Card delay={0.42}>
        <Head icon={<Users size={18} />} title="أفضل الزبائن" sub={`${num(data.customers.buyers)} مشتري · ${num(data.customers.newInPeriod)} جديد`} />
        <div className="nq-stack">{data.topBuyers.length === 0 ? <div className="nq-empty">لا يوجد زبائن بالفترة</div> : data.topBuyers.slice(0, 5).map((b, i) => (
          <div key={b.phone} className={cx('nq-rank', i === 0 && 'best')}>
            <div className="nq-rank-top"><div><span className="nq-rank-no">{i + 1}</span><b>{b.name}</b></div><strong>{iqd(b.revenue)}</strong></div>
            <div className="nq-rank-foot"><span>{b.orders} طلب · {b.delivered} مُسلّم</span><span>{b.governorateName?.ar}</span></div>
          </div>
        ))}</div>
      </Card>
      <Card delay={0.44} className="span-2">
        <Head icon={<MapPin size={18} />} title="الطلبات حسب المحافظة" sub="عدد الطلبات والمُسلّم منها" />
        <div className="nq-chart h280">{govs.length ? <ResponsiveContainer width="100%" height="100%">
          <BarChart data={govs} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}><defs><pattern id="rp-hatch-b" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#ef7342" /><rect width="2" height="6" fill="rgba(255,255,255,.22)" /></pattern></defs>
            <CartesianGrid strokeDasharray="3 3" stroke={GRID} vertical={false} />
            <XAxis reversed dataKey="name" stroke={AXIS} fontSize={11} interval={0} />
            <YAxis orientation="right" stroke={AXIS} fontSize={12} width={32} allowDecimals={false} />
            <Tooltip cursor={{ fill: 'rgba(239,115,66,.06)' }} contentStyle={TIP} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar name="الطلبات" dataKey="orders" fill={BROWN_L} radius={[8, 8, 3, 3]} />
            <Bar name="المُسلّم" dataKey="delivered" fill="url(#rp-hatch-b)" radius={[8, 8, 3, 3]} />
          </BarChart>
        </ResponsiveContainer> : <div className="nq-empty">لا توجد طلبات</div>}</div>
      </Card>
    </div>
    <p className="nq-foot"><PieIcon size={14} /> المقارنة مع <bdi dir="ltr">{previousLabel}</bdi></p>
  </main>;
}
