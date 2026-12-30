import { redirect } from 'next/navigation';
import { WhatsAppSetup } from '@/components/admin/whatsapp-setup';
import { requireAdminSection } from '@/lib/admin-auth';
import { ensureConfig, getHealth } from '@/lib/whatsapp/config';
import { publicConfig, templatesByEvent } from '@/lib/whatsapp/data';
import { EVENT_DEFS, FOOTER, VARIABLES } from '@/lib/whatsapp/rules';
import { storeBase } from '@/lib/whatsapp/templates';

export const metadata = { title: 'WhatsApp settings' };
export const dynamic = 'force-dynamic';
export default async function WhatsAppSetupPage() {
  if (!(await requireAdminSection('configuration', 'view'))) redirect('/admin');
  const [config, templates, health, base, manage] = await Promise.all([ensureConfig(), templatesByEvent(), getHealth(), storeBase(), requireAdminSection('configuration', 'manage')]);
  // The verify token is part of the setup, so only people who may change settings see it.
  const visible = publicConfig(config);
  return <WhatsAppSetup initial={manage ? visible : { ...visible, verifyToken: '' }} initialTemplates={templates} defs={EVENT_DEFS} samples={VARIABLES} footer={FOOTER} health={health} webhook={`${base}/api/whatsapp/webhook`} canManage={!!manage} />;
}
