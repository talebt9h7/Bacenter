import { redirect } from 'next/navigation';
import QRCode from 'qrcode';
import { MarketingPermission } from '@/components/admin/marketing-audience';
import { requireAdminSection } from '@/lib/admin-auth';
import { consentCount } from '@/lib/marketing/data';
import { joinLink } from '@/lib/marketing/join';
import { loadPeople } from '@/lib/whatsapp/audience';
import { consentSources } from '@/lib/whatsapp/campaigns';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';

export const metadata = { title: 'Permission' };
export const dynamic = 'force-dynamic';
export default async function PermissionPage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const config = await loadConfig(), link = isConnected(config) ? joinLink(config) : '';
  const [people, sources, setup, qr] = await Promise.all([loadPeople(), consentSources(), requireAdminSection('configuration', 'manage'), link ? QRCode.toString(link, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' }) : '']);
  return <MarketingPermission counts={consentCount(people)} sources={sources} link={link} qr={qr} asking={config.askMarketing} live={config.mode === 'live'} canSetup={!!setup} />;
}
