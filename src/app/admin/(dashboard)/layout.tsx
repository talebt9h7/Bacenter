import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getAdminActor } from '@/lib/admin-auth';
import { AdminNav } from '@/components/admin/admin-nav';
import { AdminArabic } from '@/components/admin/admin-arabic';
import { WhatsAppLive } from '@/components/admin/whatsapp-live';
import { getConfig } from '@/lib/whatsapp/config';

export const metadata = { title: { default: 'Admin', template: '%s | Admin' } };
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const actor = await getAdminActor();
  if (!actor) redirect('/admin/login');
  const chats = !!(await getConfig()).connectedAt && (actor.type === 'owner' || !!actor.permissions.sales?.view);
  return <div className="admin-shell"><AdminNav actor={actor} /><div className="admin-main">{children}</div><AdminArabic />{chats && <WhatsAppLive />}</div>;
}
