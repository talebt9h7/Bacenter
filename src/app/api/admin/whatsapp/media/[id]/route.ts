import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { waMessages } from '@/db/schema';
import { requireAdminSection } from '@/lib/admin-auth';
import { fetchMedia } from '@/lib/whatsapp/client';
import { loadConfig } from '@/lib/whatsapp/config';
import { readCopy } from '@/lib/whatsapp/keep';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const INLINE = /^(image\/(jpeg|png|webp|gif)|audio\/(ogg|mpeg|mp4|aac|amr)|video\/(mp4|3gpp)|application\/pdf)$/;
/** A photo, voice note or file from a chat, by our message id: our copy when there is one, otherwise from Meta. Safari plays sound and video only when parts of a file can be asked for. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAdminSection('sales', 'view'))) return new NextResponse('Forbidden', { status: 403 });
  const id = Number((await params).id), range = request.headers.get('range');
  const [row] = Number.isInteger(id) ? await db.select({ media: waMessages.media }).from(waMessages).where(eq(waMessages.id, id)) : [];
  if (!row?.media) return new NextResponse('Not available', { status: 404 });
  const headers = (mime: string) => { const safe = INLINE.test(mime); return { 'Content-Type': safe ? mime : 'application/octet-stream', 'Content-Disposition': `${safe ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(row.media!.name || `whatsapp-${id}`)}`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'private, max-age=86400', 'Accept-Ranges': 'bytes' }; };
  const slice = (data: Buffer, mime: string) => {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? ''), size = data.length;
    if (!m || (!m[1] && !m[2])) return new NextResponse(new Uint8Array(data), { headers: { ...headers(mime), 'Content-Length': String(size) } });
    const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (from > to || from >= size) return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    return new NextResponse(new Uint8Array(data.subarray(from, to + 1)), { status: 206, headers: { ...headers(mime), 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': String(to - from + 1) } });
  };
  const copy = await readCopy(id);
  if (copy) return slice(copy.data, copy.mime);
  const file = await fetchMedia(await loadConfig(), row.media.id, range).catch(() => null);
  if (!file) return new NextResponse('Not available', { status: 404 });
  return new NextResponse(file.body, { status: file.partial ? 206 : 200, headers: { ...headers(file.mime || row.media.mime), ...(file.partial ? { 'Content-Range': file.partial } : {}), ...(file.length ? { 'Content-Length': file.length } : {}) } });
}
