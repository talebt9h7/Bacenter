import { NextRequest, NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { products, productVariants, waCampaigns, waMessages } from '@/db/schema';
import { readClickCode, verifyTrackToken } from '@/lib/order-track';

export const dynamic = 'force-dynamic';
/** Short links for WhatsApp buttons: /t/UR-4F2A9C.<token> opens that order, /t/p-123 opens a product in that colour,
 * /t/c-… is a campaign button and counts the visit. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const go = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  const messageId = readClickCode(code);
  if (messageId) {
    const [m] = await db.select({ campaignId: waMessages.campaignId, target: waCampaigns.target }).from(waMessages).innerJoin(waCampaigns, eq(waCampaigns.id, waMessages.campaignId)).where(eq(waMessages.id, messageId));
    if (!m) return go('/');
    if (request.method === 'GET') await db.update(waMessages).set({ clicks: sql`${waMessages.clicks} + 1`, clickedAt: sql`coalesce(${waMessages.clickedAt}, now() at time zone 'utc')` }).where(eq(waMessages.id, messageId));
    const url = new URL(m.target.startsWith('/') && !m.target.startsWith('//') ? m.target : '/', request.nextUrl.origin);
    url.searchParams.set('utm_source', 'whatsapp'); url.searchParams.set('utm_medium', 'campaign'); url.searchParams.set('utm_campaign', `wa-${m.campaignId}`);
    return go(url.pathname + url.search);
  }
  const product = /^p-(\d{1,9})$/.exec(code);
  if (product) {
    const [v] = await db.select({ id: products.id, color: productVariants.name, size: productVariants.size, published: products.published }).from(productVariants).innerJoin(products, eq(products.id, productVariants.productId)).where(eq(productVariants.id, Number(product[1])));
    return go(v?.published ? `/products/${encodeURIComponent(v.id)}?color=${encodeURIComponent(v.color)}${v.size ? `&size=${encodeURIComponent(v.size)}` : ''}` : '/');
  }
  const order = /^([A-Za-z0-9-]{3,30})\.([\w-]{22})$/.exec(code);
  return go(order && verifyTrackToken(order[1], order[2]) ? `/my-orders?ref=${encodeURIComponent(order[1])}&t=${order[2]}` : '/my-orders');
}
