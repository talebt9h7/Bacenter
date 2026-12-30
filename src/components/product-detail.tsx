'use client';
import Link from '@/components/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { playProductOpen } from '@/lib/motion';
import dynamic from 'next/dynamic';
import { LazySection } from './lazy-section';
import { ArrowRight, Banknote, ChevronDown, ChevronLeft, ChevronRight, CreditCard, Layers, LoaderCircle, LockKeyhole, ShieldCheck, ZoomIn } from 'lucide-react';
import { categories } from '@/lib/catalog';
import { hoverImage, mediaSrc, mediaSrcSet, primaryImage, PLACEHOLDER_IMAGE, type Product, type ProductColor } from '@/lib/types';
import { useStore } from './store-provider';
import { useLanguage } from './language-provider';
import { storeT } from '@/lib/i18n-store';
import { ProductCard } from './product-card';
import { PromoCountdown, usePromoLive } from './promo-price';
import { colorGroups, findVariant, hasSizes, sizeOptions, variantLabel, variantPricing } from '@/lib/variants';
import { track } from '@/lib/track';
import { Modal, ModalHeading } from './modal';
import { StockAlertButton } from './stock-alert';
// Parts that many products don't have, or that sit at the bottom of the page, load as separate chunks.
const ProductVideo = dynamic(() => import('./product-video').then(m => m.ProductVideo));
const BundleCard = dynamic(() => import('./bundle-card').then(m => m.BundleCard));
const ProductReviews = dynamic(() => import('./product-reviews').then(m => m.ProductReviews), { ssr: false });
import type { ReviewSummary } from '@/lib/reviews';
import type { BundleView } from '@/lib/bundles';
import type { ProductPageBanner } from '@/lib/product-page-banner';
import { formatDimensions, formatWarranty, formatWeight, pick, pickList, type HighlightIcon } from '@/lib/product-details';
import { BadgeCheck, Coins, CreditCard as CardIcon, Droplets, Feather, Gift, Hand, KeyRound, Laptop, Lock, Magnet, Nfc, RulerDimensionLine, Smartphone, Zap } from 'lucide-react';
import { swatch } from '@/lib/swatch';

/** One item of the product gallery: a photo, or the colour's short video (always the second item). */
type Slide = { kind: 'image'; src: string } | { kind: 'video'; src: string; poster: string };
function slidesOf(item: ProductColor): Slide[] {
  const photos = item.images.length ? item.images : [PLACEHOLDER_IMAGE];
  const list: Slide[] = photos.map(src => ({ kind: 'image', src }));
  if (item.video) list.splice(Math.min(1, list.length), 0, { kind: 'video', src: item.video, poster: item.videoPoster || photos[0] });
  return list;
}
/** Gallery position of a photo (the video sits at position 1, so later photos move one along). */
const slideOfPhoto = (item: ProductColor, photo: number) => (item.video && photo >= 1 ? photo + 1 : photo);

/** The gallery video: muted and looping like a moving photo, paused while it is off screen. */
function GalleryVideo({ src, poster, label }: { src: string; poster: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const video = ref.current;
    if (!video || still || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) void video.play().catch(() => undefined); else video.pause(); }, { threshold: 0.25 });
    observer.observe(video);
    return () => observer.disconnect();
  }, [src, still]);
  return <video ref={ref} key={src} className="product-main-video" src={src} poster={poster} muted loop playsInline autoPlay={!still} controls={still} preload="metadata" aria-label={label} />;
}

const HIGHLIGHT_ICON_COMPONENTS: Record<HighlightIcon, typeof CardIcon> = { cards: CardIcon, cash: Banknote, coins: Coins, rfid: Nfc, slim: Feather, size: RulerDimensionLine, leather: Layers, handmade: Hand, magnet: Magnet, lock: Lock, key: KeyRound, phone: Smartphone, laptop: Laptop, water: Droplets, weight: Feather, warranty: BadgeCheck, gift: Gift, quick: Zap };

export function ProductDetail({ product, related, initialColor, initialSize, banner, bundles = [], reviews }: { product: Product; related: Product[]; initialColor?: string; initialSize?: string; banner?: ProductPageBanner | null; bundles?: BundleView[]; reviews?: ReviewSummary }) {
  const { language } = useLanguage();
  const displayColorName = (item: ProductColor) => language === 'ar' ? (item.nameAr || item.name) : item.name;
  // ?color= may hold the English or the Arabic colour name (links are built in either language).
  const wanted = initialColor?.trim().toLowerCase();
  const sized = hasSizes(product);
  const sizes = sized ? sizeOptions(product) : [];
  const swatches = sized ? colorGroups(product) : product.colors;
  const wantedSize = initialSize?.trim().toLowerCase();
  const startGroup = swatches.find(item => wanted && (item.name.toLowerCase() === wanted || (item.nameAr || '').toLowerCase() === wanted)) || swatches.find(item => item.stock > 0) || swatches[0];
  // With sizes, the selection is a colour × size variant; ?size= may name the size in either language.
  const startColor = sized ? (findVariant(product, startGroup.name, sizes.find(o => wantedSize && (o.size.toLowerCase() === wantedSize || o.sizeAr.toLowerCase() === wantedSize))?.size) ?? startGroup) : startGroup;
  const [color, setColor] = useState<ProductColor>(startColor);
  const [quantity, setQuantity] = useState(1);
  // Key of the main photo that has finished loading; until then a low-res copy shows behind it.
  const [loadedPhoto, setLoadedPhoto] = useState('');
  const [imageIndex, setImageIndex] = useState(() => slideOfPhoto(startColor, startColor.primaryIndex));
  const [zoom, setZoom] = useState(false);
  const { moneyIqd, money, region, addToCart, busy, settings } = useStore();
  const displayName = language === 'ar' ? (product.nameAr || product.name) : product.name;
  const displaySubtitle = language === 'ar' ? (product.subtitleAr || product.subtitle) : product.subtitle;
  const displayDescription = language === 'ar' ? (product.descriptionAr || product.description) : product.description;
    const t = (label: string) => storeT(label, language);
  const slides = slidesOf(color);
  const safeIndex = Math.min(imageIndex, slides.length - 1);
  const slide = slides[safeIndex];
  // Product-page content from the admin editor, in the shopper's language (falls back to the other language).
  const details = product.details;
  const headline = pick(language, details.headline, details.headlineAr);
  const features = pickList(language, details.features, details.featuresAr);
  const dimensions = formatDimensions(details, language);
  const weight = formatWeight(details, language);
  const specRows = [
    ...(dimensions ? [{ label: language === 'ar' ? 'الأبعاد الخارجية (الطول × العرض × السمك)' : 'External dimensions (L × W × D)', value: dimensions }] : []),
    ...(weight ? [{ label: language === 'ar' ? 'الوزن' : 'Weight', value: weight }] : []),
    ...(product.capacity ? [{ label: language === 'ar' ? 'السعة' : 'Capacity', value: product.capacity }] : []),
    ...details.specs.map(row => ({ label: pick(language, row.label, row.labelAr), value: pick(language, row.value, row.valueAr) })),
  ];
  const warrantyPeriod = formatWarranty(details.warrantyMonths, language);
  const warrantyText = pick(language, details.warranty, details.warrantyAr);
  const materials = pick(language, details.materials, details.materialsAr);
  const story = details.story;
  const categoryName = categories.find(item => item.id === product.category)?.name || 'Products';
  const promoLive = usePromoLive(product.promotion) && !!product.originalPriceIqd;
  const pricing = variantPricing(product, color);
  const shownPrice = promoLive ? pricing.price : pricing.regular;
  const displaySize = (item: ProductColor) => language === 'ar' ? (item.sizeAr || item.size || '') : (item.size || '');
  useEffect(() => { track.viewItem({ id: product.id, name: product.name, price: product.salePriceIqd, category: product.category }); }, [product.id, product.name, product.salePriceIqd, product.category]);
  const soldOut = color.stock <= 0; const lowStock = color.stock > 0 && color.stock <= 5;
  const maxQuantity = Math.max(1, Math.min(10, color.stock));
  // The gallery position is shared by all colours: on photo 3 of one colour, switching colour
  // shows photo 3 of the other (or its last photo if it has fewer). The URL keeps the colour
  // and the photo as ?color=…#slide-N (zero-based), so a shared link opens on the same view.
  function syncUrl(nextColor: ProductColor, index: number) {
    const url = new URL(window.location.href);
    url.searchParams.set('color', nextColor.name);
    if (nextColor.size) url.searchParams.set('size', nextColor.size); else url.searchParams.delete('size');
    url.hash = `slide-${index}`;
    window.history.replaceState(window.history.state, '', url);
  }
  function showImage(index: number, count = slides.length) {
    const next = (index + count) % count;
    setImageIndex(next);
    syncUrl(color, next);
  }
  function chooseColor(picked: ProductColor) {
    // Keep the chosen size when switching colour on a sized product.
    selectVariant(sized ? (findVariant(product, picked.name, color.size) ?? picked) : picked);
  }
  function selectVariant(item: ProductColor) {
    const next = Math.min(safeIndex, slidesOf(item).length - 1);
    setColor(item);
    setImageIndex(next);
    setQuantity(current => Math.min(current, Math.max(1, Math.min(10, item.stock))));
    syncUrl(item, next);
  }
  // Open on the photo named in the link (#slide-N). Read after mount because the server never sees the hash.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const match = window.location.hash.match(/^#slide-(\d+)$/);
      if (match) setImageIndex(Math.min(Number(match[1]), slidesOf(startColor).length - 1));
    });
    return () => cancelAnimationFrame(frame);
  }, [startColor]);
  // Swipe between photos on touch screens.
  const mainPhoto = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  function onTouchStart(event: React.TouchEvent) { const t0 = event.touches[0]; touchStart.current = { x: t0.clientX, y: t0.clientY }; }
  function onTouchEnd(event: React.TouchEvent) {
    const start = touchStart.current; touchStart.current = null;
    if (!start || slides.length < 2) return;
    const t1 = event.changedTouches[0]; const dx = t1.clientX - start.x; const dy = t1.clientY - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) showImage(safeIndex + (dx < 0 ? 1 : -1));
  }
  // Same-position photo of every other colour, fetched ahead so switching colour is instant.
  const neighbourImages = product.colors.filter(item => item.id !== color.id && item.images.length).flatMap(item => { const s = slidesOf(item); const at = s[Math.min(safeIndex, s.length - 1)]; return at.kind === 'image' ? [at.src] : []; });
  // Opened from a product card: the big photo grows out of the card and the details slide up.
  useLayoutEffect(() => {
    const page = mainPhoto.current?.closest('.product-page');
    const rest = page ? [...page.querySelectorAll<HTMLElement>('.product-thumbnails, .product-detail-layout > :not(.product-gallery)')] : [];
    playProductOpen(mainPhoto.current, rest);
  }, []);
  return <main className="product-page" dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <div className="product-detail-layout">
      <div className="product-gallery">
        <div ref={mainPhoto} className={`product-main-image${slide.kind === 'video' ? ' has-video' : ''}`} style={slide.kind === 'video' || loadedPhoto === `${color.id}-${safeIndex}` ? undefined : { backgroundImage: `url("${mediaSrc(slide.src, 640)}")` }} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onKeyDown={event => { if (event.key === 'ArrowRight') showImage(safeIndex + 1); if (event.key === 'ArrowLeft') showImage(safeIndex - 1); }}>
          {slide.kind === 'video' ? <GalleryVideo src={slide.src} poster={mediaSrc(slide.poster, 1280)} label={`${displayName} — ${displayColorName(color)}, ${language === 'ar' ? 'فيديو' : 'video'}`} /> : <img key={`${color.id}-${safeIndex}`} ref={img => { if (img?.complete && img.naturalWidth > 0 && loadedPhoto !== `${color.id}-${safeIndex}`) setLoadedPhoto(`${color.id}-${safeIndex}`); }} onLoad={() => setLoadedPhoto(`${color.id}-${safeIndex}`)} src={mediaSrc(slide.src, 1280)} srcSet={mediaSrcSet(slide.src, [640, 960, 1280, 1600])} sizes="(max-width: 767px) 100vw, 60vw" fetchPriority="high" alt={`${displayName} in ${displayColorName(color)}, photo ${safeIndex + 1} of ${slides.length}`} onClick={() => setZoom(true)} />}
          {soldOut ? <span className="product-badge sold-out-badge">{t('Sold out')}</span> : product.badge && <span className="product-badge">{product.badge}</span>}

        </div>
        {neighbourImages.map(image => <link key={image} rel="prefetch" as="image" href={mediaSrc(image, 1280)} />)}
        <div className="product-thumbnails" aria-label={`${displayColorName(color)} photos`}>
          {slides.map((item, index) => <button key={`${color.id}-${item.src}-${index}`} className={`${safeIndex === index ? 'selected' : ''}${item.kind === 'video' ? ' thumb-video' : ''}`} onClick={() => showImage(index)} aria-label={item.kind === 'video' ? (language === 'ar' ? 'عرض الفيديو' : 'Play video') : `${t('Show photo')} ${index + 1}`} aria-pressed={safeIndex === index}><img src={mediaSrc(item.kind === 'video' ? item.poster : item.src, 160)} alt={item.kind === 'video' ? '' : `${displayColorName(color)} photo ${index + 1}`} />{item.kind === 'video' && <span className="thumb-play" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M8 5.5v13l11-6.5z" fill="currentColor" /></svg></span>}</button>)}
        </div>
      </div>

      <div className="product-buy-box">
        <div className="product-heading">
          <h1>{displayName}</h1>
          {promoLive && pricing.regular > pricing.price ? <div className="product-price on-sale"><span className="price-now">{moneyIqd(pricing.price)}</span><s className="price-was">{moneyIqd(pricing.regular)}</s><span className="price-save">{language === 'ar' ? `وفّر ${moneyIqd(pricing.regular - pricing.price)}` : `Save ${moneyIqd(pricing.regular - pricing.price)}`}</span></div> : <div className="product-price">{moneyIqd(shownPrice)}</div>}
          {lowStock && <p className="stock-left">{language === 'ar' ? <>تبقّى <b>{color.stock}</b> فقط في المخزون!</> : <>Only <b>{color.stock}</b> left in stock!</>}</p>}
          {promoLive && product.promotion && <div className="promo-panel"><span className="promo-panel-name">{(language === 'ar' ? product.promotion.badgeAr || product.promotion.nameAr : product.promotion.badge || product.promotion.name) || `−${product.promotion.percentOff}%`}</span>{product.promotion.showCountdown && <PromoCountdown endsAt={product.promotion.endsAt} language={language} refreshOnEnd />}</div>}
        </div>

        {sized && <label className="size-picker">
          <span className="material-label">{language === 'ar' ? 'القياس:' : 'Size:'}</span>
          <span className="size-select"><select value={color.size} aria-label={t('Size')} onChange={event => { const size = event.target.value; const same = product.colors.find(c => c.name === color.name && c.size === size && c.images.length); const v = same ?? product.colors.find(c => c.size === size && c.images.length && c.stock > 0) ?? product.colors.find(c => c.size === size && c.images.length) ?? findVariant(product, color.name, size); if (v) selectVariant(v); }}>
            {sizes.map(option => { const v = product.colors.find(c => c.name === color.name && c.size === option.size && c.images.length) ?? product.colors.find(c => c.size === option.size && c.images.length); const out = !v || v.stock <= 0; return <option key={option.size} value={option.size} disabled={!v}>{language === 'ar' ? option.sizeAr : option.size}{out && v ? (language === 'ar' ? ' (نفد)' : ' (sold out)') : ''}</option>; })}
          </select><span className="size-chev" aria-hidden="true"><ChevronDown size={16} strokeWidth={2.2} /></span></span>
        </label>}

        {!sized && product.capacity && <label className="capacity-field"><span>{t('Size')}</span><select value={product.capacity} aria-label={t('Size')} onChange={() => undefined}><option>{product.capacity}</option></select></label>}

        <div className="material-label">{language === 'ar' ? 'المادة واللون:' : 'Material & color:'}</div>
        <div className="detail-swatches" aria-label={t('Choose a color')}>
          {(sized ? swatches.filter(item => product.colors.some(c => c.name === item.name && c.size === color.size && c.images.length)) : swatches).map(item => <div className="detail-swatch-wrap" key={item.id}>
            <button
              type="button"
              title={item.stock > 0 ? displayColorName(item) : `${displayColorName(item)} — ${t('Sold out')}`}
              aria-label={`${t('Choose a color')}: ${displayColorName(item)}`}
              aria-pressed={color.name === item.name}
              className={`${color.name === item.name ? 'selected' : ''} ${item.stock <= 0 ? 'swatch-sold-out' : ''}`}
              style={{ '--swatch': swatch(item.hex) } as React.CSSProperties}
              onClick={() => chooseColor(item)}
            >
              {(() => { const shown = sized ? (findVariant(product, item.name, color.size) ?? item) : item; const src = shown.images[shown.primaryIndex] ?? shown.images[0]; return src ? <img src={mediaSrc(src, 160)} alt="" aria-hidden="true" /> : <span className="swatch-color-fill" aria-hidden="true" />; })()}
            </button>
            <span>{displayColorName(item)}</span>
          </div>)}
        </div>

        {soldOut && <p className="sold-out-line">{sized ? (language === 'ar' ? 'نفد هذا القياس بهذا اللون' : 'Sold out in this size') : t('Sold out in this color')}</p>}
        <div className="buy-actions">
          {soldOut ? <StockAlertButton key={color.id} variantId={color.id} product={displayName} variant={variantLabel(displayColorName(color), displaySize(color))} className="button button-orange stock-alert-main" /> : <button className="button button-orange product-add-to-cart" onClick={event => void addToCart(color.id, quantity, { variantId: color.id, productId: product.id, name: product.name, nameAr: product.nameAr || product.name, color: variantLabel(color.name, color.size), colorAr: variantLabel(color.nameAr || color.name, color.sizeAr || color.size), salePriceIqd: pricing.price, originalPriceIqd: promoLive ? pricing.regular : undefined, image: primaryImage(color), capacity: sized ? null : product.capacity ?? null, stock: color.stock }, { from: [document.querySelector('.product-main-image img'), event.currentTarget], image: mediaSrc(primaryImage(color), 320) })}>{language === 'ar' ? 'إضافة إلى السلة' : 'ADD TO CART'}</button>}
          <a
            className="button button-orange whatsapp-inquiry-button is-icon"
            aria-label={language === 'ar' ? 'استفسر عبر الواتساب' : 'Ask via WhatsApp'}
            title={language === 'ar' ? 'استفسر عبر الواتساب' : 'Ask via WhatsApp'}
            href={`https://wa.me/${String(settings.whatsapp || '').replace(/\D/g, '')}?text=${encodeURIComponent(language === 'ar' ? `مرحباً، أرغب بطلب:\n${displayName}\nالسعر: ${moneyIqd(pricing.price)}\nالكمية: ${quantity}\nاللون: ${displayColorName(color)}${color.size ? `\nالقياس: ${displaySize(color)}` : ''}` : `Hello, I would like to place an order:\n${displayName}\nPrice: ${moneyIqd(pricing.price)}\nQuantity: ${quantity}\nColor: ${displayColorName(color)}${color.size ? `\nSize: ${displaySize(color)}` : ''}`)}`}
            target="_blank"
            rel="noreferrer"
          >
            <svg className="whatsapp-brand-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path fill="currentColor" d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.67-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.075-.792.372-.273.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.095 3.2 5.077 4.487.709.306 1.262.489 1.694.626.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982 1-3.648-.235-.374a9.86 9.86 0 1 1 8.372 4.632m8.14-18.012A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.893c0 2.096.547 4.142 1.588 5.946L.057 24l6.304-1.654a11.893 11.893 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.82 11.82 0 0 0-3.751-8.128"/>
            </svg>
          </a>
        </div>
        {displayDescription && <p className="product-description">{displayDescription}</p>}
        {(headline || details.highlights.length > 0) && <section className="product-overview" aria-label={language === 'ar' ? 'نظرة سريعة على المنتج' : 'At a glance'}>
          {headline && <h2 className="product-headline">{headline}</h2>}
          {details.highlights.length > 0 && <ul className="product-highlights">
            {details.highlights.map((item, index) => { const Icon = HIGHLIGHT_ICON_COMPONENTS[item.icon]; return <li key={index}><Icon size={26} strokeWidth={1.3} aria-hidden="true" /><span>{pick(language, item.text, item.textAr)}</span></li>; })}
          </ul>}
        </section>}

        {features.length > 0 && <details className="product-accordion product-features-accordion" open>
          <summary>{language === 'ar' ? 'المميزات' : 'Features'}</summary>
          <div><ul className="product-feature-list">{features.map((feature, index) => <li key={index}>{feature}</li>)}</ul></div>
        </details>}
        {specRows.length > 0 && <details className="product-accordion product-specifications-accordion">
          <summary>{language === 'ar' ? 'المواصفات' : 'Specifications'}</summary>
          <div className="product-specifications-content">
            <dl className="product-spec-list">{specRows.map((row, index) => <div key={index}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
            {details.dimensionsImage && <img className="product-dimensions-image" src={mediaSrc(details.dimensionsImage, 1280)} alt={language === 'ar' ? 'رسم يوضح أبعاد المنتج' : 'Product dimensions diagram'} loading="lazy" />}
          </div>
        </details>}
        {(warrantyPeriod || warrantyText) && <details className="product-accordion">
          <summary>{warrantyPeriod ? (language === 'ar' ? `ضمان ${warrantyPeriod}` : `${warrantyPeriod} warranty`) : (language === 'ar' ? 'الضمان' : 'Warranty')}</summary>
          <div>{warrantyText && <p>{warrantyText}</p>}<Link href="/info/warranty">{language === 'ar' ? 'اقرأ سياسة الضمان' : 'Read our warranty policy'}</Link></div>
        </details>}
        {materials && <details className="product-accordion">
          <summary>{language === 'ar' ? 'المواد والمكونات' : 'Materials & composition'}</summary>
          <div><p>{materials}</p><Link href="/info/our-materials">{t('A closer look at our materials')}</Link></div>
        </details>}
        <details className="product-accordion"><summary>{t('Shipping & returns')}</summary><div>{language === 'ar' ? <>نوصل إلى جميع محافظات العراق مع الدفع عند الاستلام. يصل الطلب إلى بغداد عادة خلال 1–2 يوم عمل، وإلى باقي المحافظات خلال 2–5 أيام. الطلبات فوق {moneyIqd(settings.freeShippingThreshold)} تحصل على توصيل مجاني. <Link href="/info/shipping">{t('Find out more.')}</Link></> : <>We deliver to all 18 governorates of Iraq with cash on delivery. Baghdad usually arrives in 1–2 business days, other governorates in 2–5. Orders over {moneyIqd(settings.freeShippingThreshold)} ship free. <Link href="/info/shipping">{t('Find out more.')}</Link></>}</div></details>
        {bundles.length > 0 && <section className="product-bundles" aria-label={language === 'ar' ? 'وفّر ضمن بكج' : 'Save with a bundle'}><h3>{language === 'ar' ? 'وفّر أكثر ضمن بكج' : 'Save more with a bundle'}</h3>{bundles.map(b => <BundleCard key={b.id} bundle={b} compact />)}</section>}
      </div>
    </div>

    {story.length > 0 && <section className={`product-story ${story.length === 2 ? 'product-story-compare' : ''}`} aria-label={language === 'ar' ? 'المنتج أثناء الاستخدام' : 'See it out and about'}>
      <h2>{language === 'ar' ? 'شوفه بالاستخدام اليومي' : 'See it out and about'}</h2>
      <div className="product-story-items">{story.map((item, index) => <figure key={item.image + index}>
        {pick(language, item.caption, item.captionAr) && <figcaption>{pick(language, item.caption, item.captionAr)}</figcaption>}
        <img src={mediaSrc(item.image, 960)} alt={`${displayName} — ${pick(language, item.caption, item.captionAr) || (language === 'ar' ? `صورة ${index + 1}` : `photo ${index + 1}`)}`} loading="lazy" />
      </figure>)}</div>
    </section>}
    {details.videoId && <ProductVideo id={details.videoId} wide={details.videoWide} title={pick(language, details.videoTitle, details.videoTitleAr) || displayName} heading={pick(language, details.videoTitle, details.videoTitleAr)} language={language} />}
    {banner?.enabled && banner.image && (() => {
      const alt = pick(language, banner.alt, banner.altAr) || displayName;
      const picture = <picture>{banner.mobileImage && <source media="(max-width: 700px)" srcSet={mediaSrc(banner.mobileImage, 960)} />}<img src={mediaSrc(banner.image, 1920)} alt={alt} loading="lazy" /></picture>;
      return <section className="product-page-banner" aria-label={alt}>{banner.href ? <Link href={banner.href}>{picture}</Link> : picture}</section>;
    })()}
    {related.length > 0 && <><div className="section-heading"><h2>{language === 'ar' ? 'منتجات تكمل اختيارك' : 'In good company'}</h2><Link className="text-link" href="/products/category/all">{t('Explore all')} <ArrowRight size={16} /></Link></div><div className="related-products">{related.map(item => <ProductCard key={item.id} product={item} />)}</div></>}
    {/* Reviews sit at the end of the page, with the form to write one. */}
    {reviews && <LazySection id="reviews" minHeight={reviews.count ? 520 : 260}>{() => <ProductReviews productId={product.id} summary={reviews} />}</LazySection>}
    {zoom && slide.kind === 'image' && <Modal title={`${displayName} image`} className="product-zoom-overlay" onClose={() => setZoom(false)}><ModalHeading title={`${displayName} — ${displayColorName(color)}`} onClose={() => setZoom(false)} /><img src={mediaSrc(slide.src, 1600)} alt={`${displayName} in ${displayColorName(color)}, enlarged photo ${safeIndex + 1}`} /></Modal>}
    {product.colors.length > 0 && <link rel="prefetch" href={mediaSrc(primaryImage(color), 1280)} />}
  </main>;
}
