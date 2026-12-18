/**
 * Category page view state kept in the page link (?sort=price-desc&cat=wallets,bags&max=150000&color=Black&filters=open),
 * so going back from a product shows the same order and filters, and the browser's scroll restore lands on the same product.
 */
export const CATALOG_SORTS = ['featured', 'newest', 'price-asc', 'price-desc', 'name'] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];
export const CATALOG_MAX_PRICE = 400000;
export type CatalogQuery = { sort: CatalogSort; categories: string[]; maxPrice: number; color: string; filtersOpen: boolean };
export const DEFAULT_CATALOG_QUERY: CatalogQuery = { sort: 'featured', categories: [], maxPrice: CATALOG_MAX_PRICE, color: '', filtersOpen: false };

type Params = Record<string, string | string[] | undefined> | URLSearchParams;
const read = (params: Params, key: string) => {
  const value = params instanceof URLSearchParams ? params.get(key) : params[key];
  return (Array.isArray(value) ? value[0] : value) ?? '';
};

export function parseCatalogQuery(params: Params): CatalogQuery {
  const sort = read(params, 'sort');
  const max = Number(read(params, 'max'));
  return {
    sort: (CATALOG_SORTS as readonly string[]).includes(sort) ? sort as CatalogSort : 'featured',
    categories: read(params, 'cat').split(',').map(s => s.trim()).filter(s => /^[a-z0-9-]{1,60}$/i.test(s)).slice(0, 20),
    maxPrice: Number.isFinite(max) && max >= 25000 && max <= CATALOG_MAX_PRICE ? Math.round(max / 5000) * 5000 : CATALOG_MAX_PRICE,
    color: read(params, 'color').slice(0, 40),
    filtersOpen: read(params, 'filters') === 'open',
  };
}

/** The current link with the view state written in (defaults left out); other parameters are kept. */
export function catalogQueryHref(current: string, query: CatalogQuery) {
  const url = new URL(current);
  const set = (key: string, value: string) => { if (value) url.searchParams.set(key, value); else url.searchParams.delete(key); };
  set('sort', query.sort === 'featured' ? '' : query.sort);
  set('cat', query.categories.join(','));
  set('max', query.maxPrice === CATALOG_MAX_PRICE ? '' : String(query.maxPrice));
  set('color', query.color);
  set('filters', query.filtersOpen ? 'open' : '');
  return url.pathname + url.search + url.hash;
}
