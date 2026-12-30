import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { requireAdminSection } from '@/lib/admin-auth';
import { joinLink } from '@/lib/marketing/join';
import { loadConfig } from '@/lib/whatsapp/config';

export const dynamic = 'force-dynamic';
/** The code for the card inside the parcel, large enough to print. */
export async function GET() {
  if (!(await requireAdminSection('sales', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const link = joinLink(await loadConfig());
  if (!link) return NextResponse.json({ error: 'اربط رقم المتجر أول.' }, { status: 400 });
  const png = await QRCode.toBuffer(link, { type: 'png', width: 1200, margin: 4, errorCorrectionLevel: 'M' });
  return new NextResponse(new Uint8Array(png), { headers: { 'Content-Type': 'image/png', 'Content-Disposition': 'attachment; filename="ur-whatsapp-offers.png"', 'Cache-Control': 'no-store' } });
}
