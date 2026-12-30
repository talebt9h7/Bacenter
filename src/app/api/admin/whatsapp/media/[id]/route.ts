import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { waMessages } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { fetchMedia } from '@/lib/whatsapp/client';
import { loadConfig } from '@/lib/whatsapp/config';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const INLINE = /^(image\/(jpeg|png|webp|gif)|audio\/(ogg|mpeg|mp4|aac|amr)|video\/(mp4|3gpp)|application\/pdf)$/;
/** A photo, voice note or file from a chat, by our message id. Meta only gives it to our server. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminSection('sales', 'view'))) return new NextResponse('Forbidden', { status: 403 });
  const id = Number((await params).id);
  const [row] = Number.isInteger(id) ? await db.select({ media: waMessages.media }).from(waMessages).where(eq(waMessages.id, id)) : [];
  const file = row?.media ? await fetchMedia(await loadConfig(), row.media.id).catch(() => null) : null;
  if (!file) return new NextResponse('Not available', { status: 404 });
  const safe = INLINE.test(file.mime);
  return new NextResponse(file.body, { headers: { 'Content-Type': safe ? file.mime : 'application/octet-stream', 'Content-Disposition': `${safe ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.media!.name || `whatsapp-${id}`)}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=86400' } });
}
