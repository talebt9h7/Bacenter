import { Suspense, type ReactNode } from 'react';
import { preload } from 'react-dom';
import { StoreProvider } from '@/components/store-provider';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import { Tracking } from '@/components/tracking';
import { SpeedInsights } from '@vercel/speed-insights/next';
import { Analytics } from '@vercel/analytics/next';
import { getPublicSettings } from '@/lib/settings';
import { getPublicTracking } from '@/lib/integrations';
import { getUpcomingPromotions } from '@/lib/promotions';
import { PromoBar, type PromoFocus } from '@/components/promo-bar';
import { getAllProducts } from '@/lib/products';
import { offerPricing } from '@/lib/variants';
import '../type-system.css';

export const revalidate = 60;
/** Offers for the strip above the header, with the time they were read (the strip picks the live one before the browser clock starts). */
async function loadPromoBar() {
  const promos = await getUpcomingPromotions();
  // An offer that covers one available product names it, with its price, and links straight to it.
  const focus: Record<number, PromoFocus> = {};
  if (promos.length) {
    try {
      const onSale = (await getAllProducts()).filter(p => p.promotion && p.colors.some(c => c.stock > 0));
      for (const promo of promos) {
        const covered = onSale.filter(p => p.promotion?.id === promo.id);
        if (covered.length === 1) focus[promo.id] = { id: covered[0].id, name: covered[0].name, nameAr: covered[0].nameAr || covered[0].name, ...offerPricing(covered[0]) };
      }
    } catch (error) { console.error('Offer strip: products unavailable, showing the general text', error); }
  }
  return { promos, focus, at: Date.now() };
}
// The storefront's main text font, fetched alongside the page so it is ready for the first paint
// (fonts.css uses font-display: optional, so text never switches font after it has appeared).
const FONT_PRELOADS = ['noto-sans-arabic-arabic-400-normal', 'noto-sans-arabic-arabic-700-normal', 'noto-sans-arabic-latin-400-normal', 'noto-sans-arabic-latin-700-normal', 'reem-kufi-arabic-700-normal'];
export default async function StoreLayout({ children }: { children: ReactNode }) {
  for (const f of FONT_PRELOADS) preload(`/fonts/${f}.woff2`, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  const [settings, tracking, promoBar] = await Promise.all([getPublicSettings(), getPublicTracking(), loadPromoBar()]);
  return <StoreProvider settings={settings}><a href="#main-content" className="skip-link">تخطَّ إلى المحتوى</a><PromoBar focus={promoBar.focus} promos={promoBar.promos} renderedAt={promoBar.at} /><Header /><div id="main-content">{children}</div><Footer /><Suspense fallback={null}><Tracking ids={tracking} /></Suspense>{/* Real-user speed numbers (LCP, INP, CLS) from shoppers' own phones, in Vercel → Speed Insights. */}<SpeedInsights />{/* Visits, sources, top pages and countries, in Vercel → Analytics (and the UR live dashboard). */}<Analytics /></StoreProvider>;
}
