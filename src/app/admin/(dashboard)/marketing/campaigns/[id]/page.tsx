import { notFound, redirect } from 'next/navigation';
import { CampaignEditor } from '@/components/admin/campaign-editor';
import { requireAdminSection } from '@/lib/admin-auth';
import { editorOptions } from '@/lib/marketing/data';
import { getSettings } from '@/lib/settings';
import { loadPeople, reachOf } from '@/lib/whatsapp/audience';
import { campaignView } from '@/lib/whatsapp/campaigns';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';

export const metadata = { title: 'Campaign' };
export const dynamic = 'force-dynamic';
export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const id = Number((await params).id), view = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await campaignView(id) : null;
  if (!view) notFound();
  const [options, settings, config, people, manage] = await Promise.all([editorOptions(), getSettings(), loadConfig(), loadPeople(), requireAdminSection('sales', 'manage')]);
  const { list, ...reach } = reachOf(people, view.campaign.audience);
  void list;
  return <CampaignEditor key={view.campaign.id} view={view} start={null} options={options} reach={reach} canManage={!!manage} connected={isConnected(config)} mode={config.mode} testPhone={config.testPhones[0] ?? ''} costUsd={config.rates.marketing} exchangeRate={settings.exchangeRate} />;
}
