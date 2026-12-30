import { redirect } from 'next/navigation';
import { CampaignEditor } from '@/components/admin/campaign-editor';
import { requireAdminSection } from '@/lib/admin-auth';
import { editorOptions } from '@/lib/marketing/data';
import { starters } from '@/lib/marketing/starters';
import { getSettings } from '@/lib/settings';
import { everyone, loadPeople, reachOf } from '@/lib/whatsapp/audience';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';

export const metadata = { title: 'New campaign' };
export const dynamic = 'force-dynamic';
export default async function NewCampaignPage({ searchParams }: { searchParams: Promise<{ idea?: string }> }) {
  if (!(await requireAdminSection('sales', 'manage'))) redirect('/admin/marketing');
  const [{ idea }, options, settings, config, people] = await Promise.all([searchParams, editorOptions(), getSettings(), loadConfig(), loadPeople()]);
  const start = starters(options.categories.map(c => c.value)).find(s => s.key === idea), audience = start?.audience ?? everyone, { list, ...reach } = reachOf(people, audience);
  void list;
  return <CampaignEditor key={idea ?? 'new'} view={null} start={start ?? null} options={options} reach={reach} canManage connected={isConnected(config)} mode={config.mode} testPhone={config.testPhones[0] ?? ''} costUsd={config.rates.marketing} exchangeRate={settings.exchangeRate} />;
}
