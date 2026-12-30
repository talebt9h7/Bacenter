import { NextRequest, NextResponse } from 'next/server';
import { requireAdminSection } from '@/lib/admin-auth';
import { getAllProducts } from '@/lib/products';
import { matchesSearch } from '@/lib/search-text';
import { primaryImage } from '@/lib/types';
import { priceOf } from '@/lib/whatsapp/product-card';

export const dynamic = 'force-dynamic';
/** Pieces staff can send in a chat: only what the shop shows, at today's price. */
export async function GET(request: NextRequest) {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const q = (request.nextUrl.searchParams.get('q') ?? '').trim().slice(0, 60);
  const list = (await getAllProducts()).filter(p => matchesSearch(q, p.nameAr, p.name, p.id, p.subtitleAr, ...p.colors.flatMap(c => [c.nameAr, c.name])));
  return NextResponse.json({ products: list.slice(0, 40).map(p => ({ id: p.id, name: p.nameAr || p.name, colors: p.colors.map(c => ({ id: c.id, name: [c.nameAr || c.name, c.sizeAr || c.size].filter(Boolean).join(' · '), hex: c.hex, stock: c.stock, image: primaryImage(c), ...priceOf(p, c) })) })) }, { headers: { 'Cache-Control': 'no-store' } });
}
