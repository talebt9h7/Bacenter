import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { MarketingAudience } from '@/components/admin/marketing-audience';
import { requireAdminSection } from '@/lib/admin-auth';
import { audienceGroups } from '@/lib/marketing/data';
import { joinLink } from '@/lib/marketing/join';
import { consentSources } from '@/lib/whatsapp/campaigns';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';

export const metadata = { title: 'Audience' };
export const dynamic = 'force-dynamic';
export default async function AudiencePage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const config = await loadConfig(), link = isConnected(config) ? joinLink(config) : '';
  const [groups, sources, setup, qr] = await Promise.all([audienceGroups(), consentSources(), requireAdminSection('configuration', 'view'), link ? QRCode.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }) : '']);
  return <MarketingAudience groups={groups} sources={sources} link={link} qr={qr} asking={config.askMarketing} live={config.mode === 'live'} canSetup={!!setup} />;
}
