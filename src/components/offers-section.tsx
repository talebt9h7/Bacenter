'use client';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { mediaSrc, mediaSrcSet, primaryImage, type Product } from '@/lib/types';
import { offerPricing } from '@/lib/variants';
import { useLanguage } from './language-provider';
import { ProductCard } from './product-card';
import { PromoCountdown, usePromoLive } from './promo-price';
import { useStore } from './store-provider';

const HOME_LIMIT = 8;

/** Products the homepage shows as offers: on a live offer that is allowed on the homepage, in stock, biggest saving first. */
export function homeOffers(products: Product[]) {
  return products
    .filter(p => p.promotion && p.promotion.showOnHome !== false && p.colors.some(c => c.stock > 0))
    .sort((a, b) => (b.promotion?.percentOff ?? 0) - (a.promotion?.percentOff ?? 0));
}

/**
 * Homepage "offers": appears by itself while an offer is live and disappears when it ends.
 * One product gets a wide card; several get a grid with a link to the full offers page.
 */
export function OffersSection({ products }: { products: Product[] }) {
  const { language } = useLanguage();
  const ar = language === 'ar';
  const items = homeOffers(products);
  // The longest-running offer decides when the whole section goes away; each card drops its own sale price on time.
  const last = items.map(p => p.promotion!).sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt))[0];
  const live = usePromoLive(last);
  if (!items.length || !live) return null;
  if (items.length === 1) return <section className="section offers-section" id="offers"><SingleOffer product={items[0]} ar={ar} /></section>;
  const first = items[0].promotion!;
  const same = items.every(p => p.promotion?.id === first.id);
  return <section className="section offers-section" id="offers">
    <div className="section-heading">
      <div><h2>{same ? (ar ? first.nameAr || first.name : first.name) : (ar ? 'العروض' : 'Offers')}</h2>{same && first.showCountdown && <PromoCountdown endsAt={first.endsAt} language={language} />}</div>
      <div className="section-heading-actions"><Link href="/collection/offers" className="text-link">{ar ? 'كل العروض' : 'All offers'} <ArrowRight size={17} /></Link></div>
    </div>
    <div className="offers-grid">{items.slice(0, HOME_LIMIT).map(p => <ProductCard key={p.id} product={p} />)}</div>
  </section>;
}

function SingleOffer({ product, ar }: { product: Product; ar: boolean }) {
  const { moneyIqd } = useStore();
  const promo = product.promotion!;
  const color = product.colors.find(c => c.stock > 0) ?? product.colors[0];
  const name = ar ? product.nameAr || product.name : product.name;
  const { price, regular, varies } = offerPricing(product);
  const image = primaryImage(color);
  const href = `/products/${product.id}?color=${encodeURIComponent(color.name)}`;
  return <article className="offer-solo">
    <Link href={href} prefetch className="offer-solo-photo" aria-label={name}>
      <img src={mediaSrc(image, 960)} srcSet={mediaSrcSet(image, [480, 640, 960, 1280])} sizes="(max-width: 767px) 100vw, 50vw" alt={name} loading="lazy" />
    </Link>
    <div className="offer-solo-copy">
      <h2>{ar ? promo.nameAr || promo.name : promo.name}</h2>
      <h3>{name}</h3>
      <p className="offer-solo-price"><b>{varies && (ar ? 'من ' : 'From ')}{moneyIqd(price)}</b>{regular > price && <s>{moneyIqd(regular)}</s>}</p>
      {regular > price && <span className="offer-solo-save">{ar ? `وفّر ${moneyIqd(regular - price)}` : `Save ${moneyIqd(regular - price)}`}</span>}
      {promo.showCountdown && <PromoCountdown endsAt={promo.endsAt} language={ar ? 'ar' : 'en'} />}
      <Link href={href} prefetch className="offer-solo-cta">{ar ? 'تسوق العرض' : 'Shop the offer'}</Link>
    </div>
  </article>;
}
