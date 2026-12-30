import { redirect } from 'next/navigation';
import { MarketingCampaigns } from '@/components/admin/marketing-hub';
import { requireAdminSection } from '@/lib/admin-auth';
import { marketingOverview } from '@/lib/marketing/data';
import { getSettings } from '@/lib/settings';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';

export const metadata = { title: 'Marketing' };
export const dynamic = 'force-dynamic';
export default async function MarketingPage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const [config, manage, settings, data] = await Promise.all([loadConfig(), requireAdminSection('sales', 'manage'), getSettings(), marketingOverview()]);
  return <MarketingCampaigns data={data} canManage={!!manage} connected={isConnected(config)} live={config.mode === 'live'} costIqd={config.rates.marketing * settings.exchangeRate} />;
}
