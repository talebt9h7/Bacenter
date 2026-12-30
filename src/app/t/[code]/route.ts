import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { products, productVariants } from '@/db/schema';
import { verifyTrackToken } from '@/lib/order-track';

export const dynamic = 'force-dynamic';
/** Short links for WhatsApp buttons: /t/UR-4F2A9C.<token> opens that order, /t/p-123 opens a product in that colour. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const go = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), { status: 302, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  const product = /^p-(\d{1,9})$/.exec(code);
  if (product) {
    const [v] = await db.select({ id: products.id, color: productVariants.name, size: productVariants.size, published: products.published }).from(productVariants).innerJoin(products, eq(products.id, productVariants.productId)).where(eq(productVariants.id, Number(product[1])));
    return go(v?.published ? `/products/${encodeURIComponent(v.id)}?color=${encodeURIComponent(v.color)}${v.size ? `&size=${encodeURIComponent(v.size)}` : ''}` : '/');
  }
  const order = /^([A-Za-z0-9-]{3,30})\.([\w-]{22})$/.exec(code);
  return go(order && verifyTrackToken(order[1], order[2]) ? `/my-orders?ref=${encodeURIComponent(order[1])}&t=${order[2]}` : '/my-orders');
}
