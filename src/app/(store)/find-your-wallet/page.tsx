import type { Metadata } from 'next';
import { WalletFinder } from '@/components/wallet-finder';
import { getAllProducts } from '@/lib/products';
import { walletsOf } from '@/lib/wallet-finder';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'اختار محفظتك', description: 'جاوب على سؤالين، كم بطاقة وكم ورقة نقدية تشيل، ونطلعلك المحفظة الجلدية المناسبة من أور للجلود.', alternates: { canonical: '/find-your-wallet' } };
export default async function FindYourWalletPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [products, query] = await Promise.all([getAllProducts(), searchParams]);
  const search = new URLSearchParams(Object.entries(query).flatMap(([k, v]) => typeof v === 'string' ? [[k, v]] : [])).toString();
  return <WalletFinder products={walletsOf(products).map(w => w.product)} initialSearch={search} />;
}
