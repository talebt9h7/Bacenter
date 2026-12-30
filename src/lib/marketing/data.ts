import { and, asc, desc, eq, gte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { categories, coupons, orders, products, productVariants, promotions } from '@/db/schema';
import { iraqGovernorates } from '@/lib/iraq';
import { baghdadDayKey, startOfBaghdadToday } from '@/lib/report-period';
import { loadPeople, reachOf, type Person } from '@/lib/whatsapp/audience';
import { listCampaigns } from '@/lib/whatsapp/campaigns';
import { starters } from './starters';

export type Option = { value: string; ar: string; en: string };
export type ProductOption = { id: string; ar: string; en: string; image: string; price: number };
export type CouponOption = { code: string; type: string; value: number; expiresAt: string | null };
/** Everything the campaign editor offers to choose from. */
export async function editorOptions() {
  const [cats, items, variants, codes] = await Promise.all([
    db.select({ id: categories.id, name: categories.name, nameAr: categories.nameAr }).from(categories).where(and(eq(categories.active, true), sql`${categories.id} <> 'all'`)).orderBy(asc(categories.sortOrder)),
    db.select({ id: products.id, name: products.name, nameAr: products.nameAr, price: products.priceCents, sale: products.salePriceIqd }).from(products).where(eq(products.published, true)).orderBy(desc(products.createdAt)),
    db.select({ productId: productVariants.productId, images: productVariants.images, primary: productVariants.primaryIndex, stock: productVariants.stock }).from(productVariants).orderBy(asc(productVariants.sortOrder)),
    db.select().from(coupons).where(and(eq(coupons.active, true), sql`(${coupons.expiresAt} is null or ${coupons.expiresAt} > now() at time zone 'utc')`, sql`(${coupons.maxUses} is null or ${coupons.usedCount} < ${coupons.maxUses})`)).orderBy(desc(coupons.id)),
  ]);
  const shown = new Map<string, string>(), stock = new Map<string, number>();
  for (const v of variants) { stock.set(v.productId, (stock.get(v.productId) ?? 0) + v.stock); const image = v.stock > 0 ? v.images[v.primary] ?? v.images[0] : undefined; if (image && !shown.has(v.productId)) shown.set(v.productId, image); }
  return {
    categories: cats.map((c): Option => ({ value: c.id, ar: c.nameAr || c.name, en: c.name })),
    governorates: iraqGovernorates.map((g): Option => ({ value: g.code, ar: g.nameAr, en: g.nameEn })),
    // Nobody is invited to a piece that is sold out.
    products: items.filter(p => (stock.get(p.id) ?? 0) > 0).map((p): ProductOption => ({ id: p.id, ar: p.nameAr || p.name, en: p.name, image: shown.get(p.id) ?? '', price: p.sale > 0 ? p.sale : p.price })),
    coupons: codes.map((c): CouponOption => ({ code: c.code, type: c.type, value: c.value, expiresAt: c.expiresAt?.toISOString() ?? null })),
  };
}
export type EditorOptions = Awaited<ReturnType<typeof editorOptions>>;

const buyers = (people: Person[]) => people.filter(p => p.orders > 0);
export const consentCount = (people: Person[]) => ({ known: people.length, agreed: people.filter(p => p.consent && !p.optedOut).length, refused: people.filter(p => p.refused || p.optedOut).length });

/** Admin → Marketing: where customers stand and what campaigns brought. */
export async function marketingOverview() {
  const today = startOfBaghdadToday(), monthStart = new Date(today.getTime() - (Number(baghdadDayKey(today).slice(8)) - 1) * 86400e3);
  const [people, campaigns] = await Promise.all([loadPeople(), listCampaigns()]);
  const bought = buyers(people), month = campaigns.filter(c => c.startedAt && c.startedAt >= monthStart), sum = (key: 'sent' | 'direct' | 'directRevenue' | 'paid') => month.reduce((n, c) => n + (c.stats?.[key] ?? 0), 0);
  return {
    ...consentCount(people), buyers: bought.length, repeat: bought.filter(p => p.orders > 1).length,
    month: { sent: sum('sent'), direct: sum('direct'), directRevenue: sum('directRevenue'), paid: sum('paid') },
    campaigns: campaigns.map(c => ({ id: c.id, name: c.name, status: c.status, reason: c.reason, sendAt: c.sendAt?.toISOString() ?? null, startedAt: c.startedAt?.toISOString() ?? null, createdAt: c.createdAt.toISOString(), stats: c.stats })),
  };
}
export type MarketingOverview = Awaited<ReturnType<typeof marketingOverview>>;
/** The ready-made campaigns with how many people each would reach today. */
export async function marketingIdeas() {
  const [people, cats] = await Promise.all([loadPeople(), db.select({ id: categories.id }).from(categories)]);
  return starters(cats.map(c => c.id)).map(s => { const { list, ...reach } = reachOf(people, s.audience); void list; return { key: s.key, ar: s.ar, en: s.en, whyAr: s.whyAr, whyEn: s.whyEn, reach }; });
}
export type MarketingIdea = Awaited<ReturnType<typeof marketingIdeas>>[number];
/** Offers running in the store, and which channel brought the last 30 days' orders. */
export async function storeOffers() {
  const now = new Date().toISOString(), since = new Date(startOfBaghdadToday().getTime() - 29 * 86400e3);
  const [promos, codes, sources] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(promotions).where(and(eq(promotions.active, true), sql`${promotions.startsAt} <= ${now}::timestamp and ${promotions.endsAt} > ${now}::timestamp`)),
    db.select({ n: sql<number>`count(*)::int` }).from(coupons).where(and(eq(coupons.active, true), sql`(${coupons.expiresAt} is null or ${coupons.expiresAt} > now() at time zone 'utc')`)),
    db.select({ source: orders.source, n: sql<number>`count(*)::int`, sales: sql<number>`coalesce(sum(${orders.subtotalCents} - ${orders.discountCents}), 0)::bigint` }).from(orders).where(and(gte(orders.createdAt, since), sql`${orders.source} <> 'wholesale' and ${orders.status} not in ('cancelled','returned')`)).groupBy(orders.source),
  ]);
  return { promotions: promos[0].n, coupons: codes[0].n, sources: sources.map(s => ({ source: s.source, n: s.n, sales: Number(s.sales) })).sort((a, b) => b.n - a.n) };
}
export type StoreOffers = Awaited<ReturnType<typeof storeOffers>>;

/** Customer groups worth talking to, each with how many of them agreed. */
export async function audienceGroups() {
  const [people, cats] = await Promise.all([loadPeople(), db.select({ id: categories.id, name: categories.name, nameAr: categories.nameAr }).from(categories).where(sql`${categories.id} <> 'all'`).orderBy(asc(categories.sortOrder))]);
  const bought = buyers(people), days = (p: Person) => (Date.now() - p.last!.getTime()) / 86400e3;
  const row = (key: string, ar: string, en: string, list: Person[]) => ({ key, ar, en, n: list.length, agreed: list.filter(p => p.consent && !p.optedOut).length });
  const places = iraqGovernorates.map(g => row(g.code, g.nameAr, g.nameEn, bought.filter(p => p.governorate === g.code))).filter(r => r.n).sort((a, b) => b.n - a.n);
  return {
    ...consentCount(people), buyers: bought.length,
    recency: [row('fresh', 'آخر 14 يوم', 'Last 14 days', bought.filter(p => days(p) <= 14)), row('warm', 'من 14 إلى 45 يوم', '14 to 45 days ago', bought.filter(p => days(p) > 14 && days(p) < 45)), row('cold', '45 يوم أو أكثر', '45 days or more', bought.filter(p => days(p) >= 45))],
    loyalty: [row('one', 'اشتروا مرة وحدة', 'Bought once', bought.filter(p => p.orders === 1)), row('repeat', 'رجعوا واشتروا', 'Came back', bought.filter(p => p.orders > 1))],
    categories: cats.map(c => row(c.id, c.nameAr || c.name, c.name, bought.filter(p => p.cats.has(c.id)))).filter(r => r.n).sort((a, b) => b.n - a.n), places: places.slice(0, 8),
  };
}
export type AudienceGroups = Awaited<ReturnType<typeof audienceGroups>>;
