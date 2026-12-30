import { redirect } from 'next/navigation';
import { MarketingCustomers } from '@/components/admin/marketing-audience';
import { requireAdminSection } from '@/lib/admin-auth';
import { audienceGroups } from '@/lib/marketing/data';

export const metadata = { title: 'Customer groups' };
export const dynamic = 'force-dynamic';
export default async function CustomersPage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  return <MarketingCustomers groups={await audienceGroups()} />;
}
