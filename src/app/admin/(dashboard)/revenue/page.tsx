import { redirect } from 'next/navigation';
import { canView, requireAdminSection } from '@/lib/admin-auth';
import { loadReports } from '@/lib/reports-data';
import { baghdadDayKey } from '@/lib/report-period';
import { RevenueView } from '@/components/admin/money-views';

export const metadata = { title: 'Revenue' };
export const dynamic = 'force-dynamic';

export default async function RevenuePage({ searchParams }: { searchParams: Promise<{ period?: string; from?: string; to?: string }> }) {
  const actor = await requireAdminSection('finance', 'view');
  if (!actor) redirect('/admin');
  const today = baghdadDayKey(new Date());
  const params = await searchParams;
  const data = await loadReports(params.period || params.from || params.to ? params : { from: `${today.slice(0, 7)}-01`, to: today });
  return <RevenueView data={data} today={today} finance={canView(actor, 'finance')} />;
}
