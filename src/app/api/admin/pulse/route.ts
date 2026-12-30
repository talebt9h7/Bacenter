import { after, NextResponse } from 'next/server';
import { and, eq, lte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { orders, productVariants, products, reviews, stockAlerts, supportMessages } from '@/db/schema';
import { getAdminActor } from '@/lib/admin-auth';
import { getSettings } from '@/lib/settings';
import { getConfig } from '@/lib/whatsapp/config';
import { unreadChats } from '@/lib/whatsapp/data';
import { tick } from '@/lib/whatsapp/campaigns';
import { dueCount } from '@/lib/whatsapp/queue';

export const dynamic = 'force-dynamic';
/** Counts for the sidebar badges: what needs the shop's attention right now. */
export async function GET() {
  if (!(await getAdminActor())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { lowStockThreshold } = await getSettings();
  const count = sql<number>`count(*)::int`;
  const [[pending], [messages], [pendingReviews], [waitingAlerts], [lowStock]] = await Promise.all([
    db.select({ n: count }).from(orders).where(eq(orders.status, 'pending')),
    db.select({ n: count }).from(supportMessages).where(eq(supportMessages.status, 'open')),
    db.select({ n: count }).from(reviews).where(eq(reviews.status, 'pending')),
    db.select({ n: count }).from(stockAlerts).where(eq(stockAlerts.status, 'waiting')),
    db.select({ n: count }).from(productVariants).innerJoin(products, eq(products.id, productVariants.productId)).where(and(eq(products.published, true), lte(productVariants.stock, lowStockThreshold))),
  ]);
  // Extra safety for WhatsApp: while the panel is open it also pushes messages whose time has come.
  const wa = await getConfig(), chats = wa.connectedAt ? await unreadChats() : 0;
  if (wa.mode !== 'off' && await dueCount()) after(() => tick({ limit: 20 }).then(() => {}, error => console.error('WhatsApp queue failed', error)));
  return NextResponse.json({ whatsapp: chats, pendingOrders: pending?.n ?? 0, openMessages: messages?.n ?? 0, pendingReviews: pendingReviews?.n ?? 0, stockAlerts: waitingAlerts?.n ?? 0, lowStock: lowStock?.n ?? 0 }, { headers: { 'Cache-Control': 'no-store' } });
}
