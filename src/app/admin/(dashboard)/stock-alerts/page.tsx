import { redirect } from 'next/navigation';
import { desc, sql } from 'drizzle-orm';
import { db } from '@/db';
import { stockAlerts } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { getAllProducts } from '@/lib/products';
import { getSettings } from '@/lib/settings';
import { getConfig } from '@/lib/whatsapp/config';
import { approvedTemplate } from '@/lib/whatsapp/templates';
import { primaryImage } from '@/lib/types';
import { StockAlertsManager, type AlertGroup } from '@/components/admin/stock-alerts-manager';

export const metadata = { title: 'Back-in-stock requests' };
export const dynamic = 'force-dynamic';
export default async function StockAlertsPage() {
  if (!(await requireAdminSection('sales', 'view'))) redirect('/admin');
  // Waiting requests first, so the row limit can only ever cut off old, finished ones.
  const [rows, products, settings] = await Promise.all([
    db.select().from(stockAlerts).orderBy(sql`${stockAlerts.status} = 'waiting' desc`, desc(stockAlerts.createdAt)).limit(3000),
    getAllProducts({ includeUnpublished: true }),
    getSettings(),
  ]);
  const byId = new Map(products.map(p => [p.id, p]));
  const groups = new Map<string, AlertGroup>();
  for (const r of rows) {
    const key = JSON.stringify([r.productId, r.color, r.size]);
    let g = groups.get(key);
    if (!g) {
      const product = byId.get(r.productId);
      const variant = product?.colors.find(c => c.id === r.variantId) ?? product?.colors.find(c => c.name === r.color && (c.size || '') === r.size);
      g = { key, productId: r.productId, name: product?.name ?? r.productId, nameAr: product?.nameAr || product?.name || r.productId, color: r.color, colorAr: r.colorAr || r.color, size: r.size, sizeAr: r.sizeAr || r.size, image: primaryImage(variant ?? product?.colors[0]), stock: variant?.stock ?? 0, people: [] };
      groups.set(key, g);
    }
    g.people.push({ id: r.id, name: r.name, phone: r.phone, status: r.status === 'contacted' ? 'contacted' : 'waiting', createdAt: r.createdAt.toISOString() });
  }
  const base = (settings.canonicalBaseUrl || 'https://ur-leather.shop').replace(/\/$/, '');
  const wa = await getConfig(), direct = wa.mode !== 'off' && !!wa.connectedAt && !!(await approvedTemplate('back_in_stock'));
  return <StockAlertsManager initial={[...groups.values()]} base={base} api={direct} />;
}
