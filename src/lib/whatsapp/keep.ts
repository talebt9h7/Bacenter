import { and, like, lt, eq } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '@/db';
import { media, waFiles } from '@/db/schema';

/**
 * Our own copies of what goes through the chats. Meta deletes a customer's file after 7 days and ours after 30, so photos,
 * voice notes and small files are kept here. Videos and bigger files are not: they would fill the database.
 */
const KEEP_MAX = 3 * 1024 * 1024, PART_MAX = 4 * 1024 * 1024, HOUR = 3600e3;
export const PARTS = 5;
export async function toJpeg(data: Buffer, side = 1600) {
  return sharp(data).rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 84 }).toBuffer();
}
/** A photo from the shop's own library (/api/media/…), as the JPEG WhatsApp accepts. */
export async function libraryPhoto(image: string, side = 1200) {
  const id = /^\/api\/media\/(\d+)/.exec(image)?.[1];
  const [row] = id ? await db.select({ data: media.data }).from(media).where(eq(media.id, Number(id))) : [];
  return row ? toJpeg(row.data, side) : null;
}
export async function keepCopy(messageId: number, type: string, mime: string, data: Buffer) {
  if (type === 'video') return;
  try {
    if (type === 'image') { data = await toJpeg(data); mime = 'image/jpeg'; }
    if (data.length <= KEEP_MAX) await db.insert(waFiles).values({ key: `m:${messageId}`, mime, data }).onConflictDoNothing();
  } catch (error) { console.error('Keeping a WhatsApp file failed', messageId, error); } // the chat still opens it from Meta
}
export async function readCopy(messageId: number) { const [row] = await db.select().from(waFiles).where(eq(waFiles.key, `m:${messageId}`)); return row ?? null; }

/** The host takes 4.5 MB a request, so a bigger file arrives in parts and is put together here. */
export async function savePart(upload: string, part: number, data: Buffer) {
  if (!data.length || data.length > PART_MAX) return false;
  if (part === 0) await db.delete(waFiles).where(and(like(waFiles.key, 'u:%'), lt(waFiles.createdAt, new Date(Date.now() - HOUR))));
  await db.insert(waFiles).values({ key: `u:${upload}:${part}`, mime: '', data }).onConflictDoUpdate({ target: waFiles.key, set: { data } });
  return true;
}
export async function takeParts(upload: string, parts: number) {
  const rows = await db.delete(waFiles).where(like(waFiles.key, `u:${upload}:%`)).returning({ key: waFiles.key, data: waFiles.data });
  const list = Array.from({ length: parts }, (_, i) => rows.find(r => r.key === `u:${upload}:${i}`)?.data);
  return list.every(x => x) ? Buffer.concat(list as Buffer[]) : null;
}
