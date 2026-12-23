import { eq } from 'drizzle-orm';
import { products } from '@/db/schema';
import { db } from '@/db';
import { requireAdminSection } from '@/lib/admin-auth';
import { notFound, redirect } from 'next/navigation';
import { getProductById } from '@/lib/products';
import { getCategories } from '@/lib/categories';
import { getSettings } from '@/lib/settings';
import { ProductEditor } from '@/components/admin/product-editor';
import { ProductMovementLedger } from '@/components/admin/product-movement-ledger';
import { normalizeLanguage } from '@/lib/i18n';
import { cookies } from 'next/headers';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ color?: string }> };
export async function generateMetadata({ params }: Props) { const { id } = await params; if (id === 'new') return { title: 'New product' }; const product = await getProductById(id, { includeUnpublished: true }); return { title: product ? `Edit ${product.name}` : 'Product' }; }
export default async function AdminProductPage({ params, searchParams }: Props) {
  const actor = await requireAdminSection('catalog', 'view');
  if (!actor) redirect('/admin');
  const { id } = await params; const { color } = await searchParams;
  const categories = await getCategories({ includeInactive: true });
  const settings = await getSettings();
  const exchangeRate = settings.exchangeRate;
  const language = normalizeLanguage((await cookies()).get('UR_lang')?.value);
  if (id === 'new') return <ProductEditor initial={null} lowStockThreshold={settings.lowStockThreshold} exchangeRate={exchangeRate} categories={categories.map(c => ({ id: c.id, name: language === 'ar' ? c.nameAr : c.name }))} />;
  const product = await getProductById(id, { includeUnpublished: true });
  if (!product) notFound();
  const [priceRow] = await db.select({ wholesalePriceIqd: products.wholesalePriceIqd }).from(products).where(eq(products.id, product.id));
  return <><ProductEditor key={`${product.id}-${color ?? ''}`} initial={product} wholesalePriceIqd={priceRow?.wholesalePriceIqd ?? 0} initialColorId={color ? Number(color) : undefined} lowStockThreshold={settings.lowStockThreshold} exchangeRate={exchangeRate} categories={categories.map(c => ({ id: c.id, name: language === 'ar' ? c.nameAr : c.name }))} /><ProductMovementLedger productId={product.id} language={language} /></>;
}
