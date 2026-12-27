import { NextRequest, NextResponse } from 'next/server';
import { and, eq, gte, sql } from 'drizzle-orm';
import { db } from '@/db';
import { products, productVariants, stockAlerts } from '@/db/schema';
import { iraqPhonePattern, normalizeIraqPhone } from '@/lib/iraq';

export const dynamic = 'force-dynamic';
/** A shopper asks to be told when a sold-out colour is back. Listed in Admin → Back-in-stock requests. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  if (typeof body.website === 'string' && body.website) return NextResponse.json({ ok: true }); // honeypot
  const ar = body.language !== 'en';
  const fail = (en: string, arText: string, status: number) => NextResponse.json({ error: ar ? arText : en }, { status });
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
  const phone = normalizeIraqPhone(typeof body.phone === 'string' ? body.phone.slice(0, 30) : '');
  const variantId = Number(body.variantId);
  if (name.length < 2) return fail('Please write your name.', 'اكتب اسمك.', 400);
  if (!iraqPhonePattern.test(phone)) return fail('Enter an Iraqi mobile number, 11 digits starting with 07.', 'اكتب رقم موبايل عراقي من 11 رقم يبدي بـ 07.', 400);
  if (!Number.isInteger(variantId) || variantId < 1) return fail('Product not found.', 'ما لگينا هذا المنتج.', 404);
  try {
    const [variant] = await db.select({ id: productVariants.id, productId: productVariants.productId, color: productVariants.name, colorAr: productVariants.nameAr, size: productVariants.size, sizeAr: productVariants.sizeAr })
      .from(productVariants).innerJoin(products, eq(products.id, productVariants.productId)).where(and(eq(productVariants.id, variantId), eq(products.published, true)));
    if (!variant) return fail('Product not found.', 'ما لگينا هذا المنتج.', 404);
    // Flood protection: 10 requests a day from one phone, 300 a day in total.
    const [{ mine, total }] = await db.select({ mine: sql<number>`(count(*) filter (where ${stockAlerts.phone} = ${phone}))::int`, total: sql<number>`count(*)::int` }).from(stockAlerts).where(gte(stockAlerts.createdAt, sql`now() - interval '1 day'`));
    if (mine >= 10 || total >= 300) return fail('Too many requests right now. Please try again tomorrow.', 'وصلت طلبات هواية اليوم. حاول باچر.', 429);
    // Asking twice for the same colour keeps the one open request.
    await db.insert(stockAlerts).values({ productId: variant.productId, variantId: variant.id, color: variant.color, colorAr: variant.colorAr ?? '', size: variant.size ?? '', sizeAr: variant.sizeAr ?? '', name, phone }).onConflictDoNothing();
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error('Stock alert failed', error);
    return fail('Could not save your request. Please try again.', 'ما گدرنا نسجل طلبك. حاول مرة ثانية.', 500);
  }
}
