import { numberFormat } from '@/lib/number-format';
import { primaryImage, type Product, type ProductColor } from '@/lib/types';

const iqd = (n: number) => `${numberFormat('en-US').format(Math.round(n))} د.ع`;
export const priceOf = (p: Product, c: ProductColor) => ({ now: c.salePriceIqd ?? c.priceIqd ?? p.salePriceIqd, before: c.originalPriceIqd ?? p.originalPriceIqd ?? 0 });
/** The message a customer gets for one piece: the same name, price and photo the shop shows today. */
export function productCard(p: Product, c: ProductColor, base: string) {
  const { now, before } = priceOf(p, c), size = c.sizeAr || c.size;
  const text = [`*${p.nameAr || p.name}*`, c.nameAr || c.name ? `اللون: ${c.nameAr || c.name}` : '', size ? `القياس: ${size}` : '', now > 0 ? `السعر: ${iqd(now)}${before > now ? ` بدل ${iqd(before)}` : ''}` : ''].filter(Boolean).join('\n');
  const q = new URLSearchParams({ ...(c.name ? { color: c.name } : {}), ...(c.size ? { size: c.size } : {}) }).toString();
  return { text, url: `${base}/products/${encodeURIComponent(p.id)}${q ? `?${q}` : ''}`, image: primaryImage(c) };
}
