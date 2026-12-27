import { redirect } from 'next/navigation';
import { listSettlements, settlementCandidates } from '@/lib/accounts';
import { openRows } from '@/lib/courier-statements';
import { CouriersView } from '@/components/admin/accounts-views';
import { accountsAccess, courierDTOs } from '../data';

export const metadata = { title: 'شركات التوصيل' };
export const dynamic = 'force-dynamic';

export default async function CouriersPage({ searchParams }: { searchParams: Promise<{ courier?: string; q?: string | string[] }> }) {
  const access = await accountsAccess();
  if (!access) redirect('/admin');
  const { courier, q } = await searchParams;
  const couriers = await courierDTOs();
  const wanted = Number(courier);
  const selected = couriers.find(c => c.id === wanted)?.id ?? couriers.find(c => c.active)?.id ?? couriers[0]?.id ?? null;
  const [candidates, settlements, review] = await Promise.all([selected ? settlementCandidates(selected) : Promise.resolve([]), listSettlements(), selected ? openRows(selected) : Promise.resolve([])]);
  return <CouriersView key={selected ?? 0} couriers={couriers} selected={selected} candidates={candidates} review={review} search={typeof q === 'string' ? q.slice(0, 80) : ''} settlements={settlements.map(s => ({ ...s, settledAt: s.settledAt.toISOString() }))} canManage={access.canManage} />;
}
