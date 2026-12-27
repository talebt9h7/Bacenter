import type { Product, ProductColor } from './types';

/**
 * "Find your wallet": matches a shopper's answers to the wallets that fit. Everything is read from what the
 * admin already keeps: capacity from the product's Cards and Notes highlights ("9-8 بطاقة", "35-25 ورقة
 * نقدية"), finish and colour from the colour names, and live stock. No imports with side effects: also tested in Node.
 */
export type ColorFamily = 'black' | 'brown' | 'green' | 'maroon';
export type Finish = 'plain' | 'textured';
export type Extra = 'clip' | 'magsafe' | 'phone' | 'slim';
export type Answers = { cards: number | null; cash: number | null; finish?: Finish | null; color?: ColorFamily | null; extra?: Extra | null };
export type Wallet = { product: Product; cards: number; cash: number | null };
export type Miss = 'color' | 'extra' | 'finish';
export type Match = { product: Product; variant: ProductColor; cards: number; cash: number | null; missing: Miss[] };

/** Options as [value, most the shopper carries]. */
export const CARD_OPTIONS = [6, 9, 12] as const;
export const CASH_OPTIONS = [0, 35, 60, 150] as const;

const latin = (s: string) => s.replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));
const plain = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/[\u064B-\u0652]/g, '');
/** Highest number in a highlight such as "9-8 بطاقة". */
function most(product: Product, icon: 'cards' | 'cash') {
  const found = product.details.highlights.filter(h => h.icon === icon).flatMap(h => (latin(`${h.textAr} ${h.text}`).match(/\d+/g) ?? []).map(Number));
  return found.length ? Math.max(...found) : null;
}
/** Wallets that state how many cards they hold; anything else can't be matched honestly. */
export function walletsOf(products: Product[]): Wallet[] {
  return products.flatMap(product => { const cards = most(product, 'cards'); return cards ? [{ product, cards, cash: most(product, 'cash') }] : []; });
}

export const isTextured = (c: ProductColor) => /مزخرف|textur|engrav/.test(plain(`${c.nameAr} ${c.name}`));
const FAMILIES: Record<ColorFamily, RegExp> = { black: /اسود|black/, brown: /بني|قهوائي|brown/, green: /اخضر|green/, maroon: /ماروني|maroon/ };
export const inFamily = (c: ProductColor, family: ColorFamily) => FAMILIES[family].test(plain(`${c.nameAr} ${c.name}`));
export function hasExtra(product: Product, variant: ProductColor, extra: Extra) {
  const d = product.details, icon = (name: string) => d.highlights.some(h => h.icon === name);
  const text = plain([d.headlineAr, d.headline, ...d.featuresAr, ...d.features, ...d.highlights.flatMap(h => [h.textAr, h.text])].join(' '));
  if (extra === 'slim') return icon('slim');
  if (extra === 'phone') return icon('phone');
  if (extra === 'magsafe') return /ماك ?سيف|magsafe/.test(text);
  // A clip can be a choice on the product ("مع حديد" / "بدون حديد"), which then decides.
  const size = plain(`${variant.sizeAr ?? ''} ${variant.size ?? ''}`);
  if (/حديد|clip/.test(size)) return !/بدون|without/.test(size);
  return /مشبك|money clip/.test(text);
}

const passes = (w: Wallet, v: ProductColor, a: Answers, miss: Miss) =>
  miss === 'color' ? !a.color || inFamily(v, a.color) : miss === 'finish' ? !a.finish || isTextured(v) === (a.finish === 'textured') : !a.extra || hasExtra(w.product, v, a.extra);

/**
 * In-stock wallets that hold what the shopper carries, closest size first. Capacity is never bent. If no
 * wallet also meets the optional wishes, the nearest ones come back with what they miss, so the page can say it.
 */
export function findWallets(wallets: Wallet[], a: Answers, limit = 4): Match[] {
  if (a.cards === null || a.cash === null) return [];
  const { cards, cash } = a;
  const weight: Record<Miss, number> = { color: 1, extra: 2, finish: 4 };
  const scored = wallets.filter(w => w.cards >= cards && (cash === 0 || (w.cash ?? 0) >= cash)).flatMap(w => {
    const options = w.product.colors.filter(v => v.stock > 0 && v.images.length).map(variant => { const missing = (Object.keys(weight) as Miss[]).filter(m => !passes(w, variant, a, m)); return { variant, missing, cost: missing.reduce((n, m) => n + weight[m], 0) }; });
    if (!options.length) return [];
    const best = options.reduce((x, y) => y.cost < x.cost ? y : x);
    // Spare room as a share of what was asked; someone without cash gets the wallets with no notes section first.
    const spare = (w.cards - cards) / cards + (cash === 0 ? (w.cash ?? 0) / 100 : ((w.cash ?? 0) - cash) / cash);
    return [{ product: w.product, variant: best.variant, cards: w.cards, cash: w.cash, missing: best.missing, cost: best.cost, spare }];
  });
  if (!scored.length) return [];
  const least = Math.min(...scored.map(s => s.cost));
  return scored.filter(s => s.cost === least).sort((x, y) => x.spare - y.spare).slice(0, limit).map(({ product, variant, cards: c, cash: m, missing }) => ({ product, variant, cards: c, cash: m, missing }));
}
