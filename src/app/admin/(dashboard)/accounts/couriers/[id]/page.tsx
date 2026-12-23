import { notFound, redirect } from 'next/navigation';
import { settlementDetail } from '@/lib/accounts';
import { statementOf } from '@/lib/courier-statements';
import { SettlementView } from '@/components/admin/accounts-views';
import { accountsAccess } from '../../data';

export const metadata = { title: 'كشف شركة التوصيل' };
export const dynamic = 'force-dynamic';

export default async function SettlementPage({ params }: { params: Promise<{ id: string }> }) {
  const access = await accountsAccess();
  if (!access) redirect('/admin');
  const id = Number((await params).id);
  const [data, statement] = await Promise.all([settlementDetail(id), statementOf(id)]);
  if (!data) notFound();
  const s = data.settlement;
  return <SettlementView canManage={access.canManage} data={{ settlement: { id: s.id, expectedIqd: s.expectedIqd, receivedIqd: s.receivedIqd, account: s.account, settledAt: s.settledAt.toISOString(), note: s.note }, courierName: data.courier?.name ?? '', orders: data.orders, statement }} />;
}
