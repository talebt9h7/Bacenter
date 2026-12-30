import { redirect } from 'next/navigation';
import { MarketingIdeas } from '@/components/admin/marketing-hub';
import { requireAdminSection } from '@/lib/admin-auth';
import { marketingIdeas } from '@/lib/marketing/data';

export const metadata = { title: 'Campaign ideas' };
export const dynamic = 'force-dynamic';
export default async function IdeasPage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const [ideas, manage] = await Promise.all([marketingIdeas(), requireAdminSection('sales', 'manage')]);
  return <MarketingIdeas ideas={ideas} canManage={!!manage} />;
}
