import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { MarketingShell } from '@/components/admin/marketing-shell';
import { requireAdminSection } from '@/lib/admin-auth';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';

export default async function MarketingLayout({ children }: { children: ReactNode }) {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const config = await loadConfig();
  return <MarketingShell connected={isConnected(config)} mode={config.mode}>{children}</MarketingShell>;
}
