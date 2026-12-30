import { redirect } from 'next/navigation';
import { MarketingStore } from '@/components/admin/marketing-hub';
import { requireAdminSection } from '@/lib/admin-auth';
import { storeOffers } from '@/lib/marketing/data';

export const metadata = { title: 'Offers and order sources' };
export const dynamic = 'force-dynamic';
export default async function StorePage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  return <MarketingStore data={await storeOffers()} />;
}
