import { redirect } from 'next/navigation';
import { WhatsAppHub } from '@/components/admin/whatsapp-hub';
import { requireAdminSection } from '@/lib/admin-auth';
import { getSettings } from '@/lib/settings';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';
import { listContacts, LOG_PAGE, messageLog, overview, thread } from '@/lib/whatsapp/data';

export const metadata = { title: 'WhatsApp' };
export const dynamic = 'force-dynamic';
export default async function WhatsAppPage({ searchParams }: { searchParams: Promise<{ tab?: string; chat?: string; state?: string; page?: string }> }) {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  const p = await searchParams, tab = p.tab === 'log' ? 'log' as const : 'chats' as const, config = await loadConfig();
  const state = ['waiting', 'sent', 'failed', 'skipped'].includes(p.state ?? '') ? p.state! : 'all', page = Math.max(1, Math.floor(Number(p.page)) || 1), chat = Number(p.chat);
  const [canManage, canSetup, settings, stats, contacts, open, log] = await Promise.all([
    requireAdminSection('sales', 'manage'), requireAdminSection('configuration', 'view'), getSettings(), overview(config),
    tab === 'chats' ? listContacts() : [], tab === 'chats' && Number.isInteger(chat) && chat > 0 ? thread(chat) : null, tab === 'log' ? messageLog({ state, page }) : null,
  ]);
  return <WhatsAppHub tab={tab} mode={config.mode} connected={isConnected(config)} canManage={!!canManage} canSetup={!!canSetup} overview={stats} exchangeRate={settings.exchangeRate} contacts={contacts} initialThread={open} log={log && { ...log, state, page, pages: Math.max(1, Math.ceil((log.counts[state] ?? 0) / LOG_PAGE)) }} />;
}
