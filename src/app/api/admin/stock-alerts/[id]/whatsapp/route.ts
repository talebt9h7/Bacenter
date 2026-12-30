import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { products, productVariants, stockAlerts, waMessages } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { isConnected, loadConfig } from '@/lib/whatsapp/config';
import { findOrCreateContact } from '@/lib/whatsapp/contacts';
import { processQueue } from '@/lib/whatsapp/queue';
import { toWaId } from '@/lib/whatsapp/rules';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
/** Tells one waiting shopper that their piece is back, and marks the request as contacted once Meta takes the message. */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireAdminSection('sales', 'manage');
  if (!actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const config = await loadConfig();
  if (!isConnected(config) || config.mode === 'off') return NextResponse.json({ error: 'إرسال واتساب متوقف. شغّله من الإعدادات.' }, { status: 409 });
  const id = Number((await params).id);
  const [a] = Number.isInteger(id) ? await db.select({ alert: stockAlerts, name: products.name, nameAr: products.nameAr, stock: productVariants.stock }).from(stockAlerts).innerJoin(products, eq(products.id, stockAlerts.productId)).leftJoin(productVariants, eq(productVariants.id, stockAlerts.variantId)).where(eq(stockAlerts.id, id)) : [];
  if (!a) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  if (!a.alert.variantId || (a.stock ?? 0) <= 0) return NextResponse.json({ error: 'القطعة بعدها نافدة.' }, { status: 409 });
  const phone = toWaId(a.alert.phone), color = a.alert.colorAr || a.alert.color, size = a.alert.sizeAr || a.alert.size;
  const row = await db.transaction(async tx => {
    const contact = await findOrCreateContact(tx, { phone, name: a.alert.name });
    if (contact.optedOut) return null;
    const [m] = await tx.insert(waMessages).values({ contactId: contact.id, direction: 'out', kind: 'event', event: 'back_in_stock', category: 'marketing', type: 'template', status: 'queued', sentBy: actor.name, dedupeKey: `alert:${id}`, data: { الاسم: a.alert.name.trim().split(/\s+/)[0], القطعة: `${a.nameAr || a.name}، اللون ${color}${size ? `، ${size}` : ''}`, link: `p-${a.alert.variantId}` } })
      .onConflictDoUpdate({ target: waMessages.dedupeKey, set: { status: 'queued', attempts: 0, wamid: null, error: null, errorCode: null, sendAfter: new Date(), createdAt: new Date() } }).returning({ id: waMessages.id });
    return m;
  });
  if (!row) return NextResponse.json({ error: 'هذا الزبون أوقف الرسائل.' }, { status: 409 });
  await processQueue({ ids: [row.id] });
  const [now] = await db.select({ status: waMessages.status, error: waMessages.error }).from(waMessages).where(eq(waMessages.id, row.id));
  if (['failed', 'skipped', 'queued'].includes(now.status)) return NextResponse.json({ error: now.error || 'ما انرسلت.' }, { status: 502 });
  await db.update(stockAlerts).set({ status: 'contacted', contactedAt: new Date() }).where(eq(stockAlerts.id, id));
  return NextResponse.json({ ok: true });
}
