import { mediaSrc } from '@/lib/types';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { LanguageProvider } from '@/components/language-provider';
import { LANGUAGE_COOKIE, normalizeLanguage } from '@/lib/i18n-store';
import { defaultSettings, getSettings } from '@/lib/settings';
import './fonts.css';
import './globals.css';
import './reference-refinements.css';
import './editorial.css';
import './typography.css';
import './cart-checkout.css';
import './product-card.css';
import './ur-brand.css';
import './product-mobile.css';
import './product-grid.css';
import './header-pill.css';
import './hero-spotlight.css';
import './hero-ring.css';
import './ur-unify.css';
import './bag-sheet.css';
import './checkout-steps.css';
import './checkout-one.css';
import './product-buy.css';
import './promo-bar.css';
import './offers-section.css';
import './home-grid.css';
import './stock-wallet.css';

export async function generateMetadata(): Promise<Metadata> {
  const s = await getSettings().catch(() => defaultSettings);
  return {
    title: { default: s.metaTitle, template: `%s | ${s.storeName}` },
    description: s.metaDescription,
    metadataBase: (() => { try { return s.canonicalBaseUrl ? new URL(s.canonicalBaseUrl) : undefined; } catch { return undefined; } })(),
    alternates: s.canonicalBaseUrl ? { canonical: '/' } : undefined,
    openGraph: { title: s.metaTitle, description: s.metaDescription, images: s.ogImage ? [s.ogImage] : undefined, siteName: s.storeName },
    twitter: { card: 'summary_large_image', title: s.metaTitle, description: s.metaDescription, images: s.ogImage ? [s.ogImage] : undefined },
    icons: { icon: mediaSrc(s.faviconUrl || s.logoUrl, 160) },
    robots: { index: s.seoIndex, follow: s.seoFollow },
  };
}
export default async function RootLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const language = normalizeLanguage(cookieStore.get(LANGUAGE_COOKIE)?.value);
  return <html lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'} data-scroll-behavior="smooth"><head>{/* Fonts are self-hosted (src/app/fonts.css) with font-display: optional; the storefront layout preloads its main weights. */}</head><body><LanguageProvider initialLanguage={language}>{children}</LanguageProvider></body></html>;
}
