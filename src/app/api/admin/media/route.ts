import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/db';
import { banners, contentPages, media, productVariants, settings, waCampaigns } from '@/db/schema';
import { eq } from 'drizzle-orm';
import { requireAdminSection } from '@/lib/admin-auth';

// Deployment refresh: keep the media route rebuild explicit for the production deployment.
export const dynamic = 'force-dynamic';
const MAX_BYTES = 8 * 1024 * 1024;

export async function GET() {
  try {
    if (!(await requireAdminSection('storefront', 'view'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    const items = await db.select({ id: media.id, filename: media.filename, mimeType: media.mimeType, size: media.size, createdAt: media.createdAt }).from(media).orderBy(media.id);
    return NextResponse.json({ items: items.reverse() });
  } catch (error) {
    console.error('Media library GET failed', error);
    return NextResponse.json({ error: 'Could not load the media library. Check the server logs for the underlying database error.' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await requireAdminSection('storefront', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const id = Number(new URL(request.url).searchParams.get('id'));
  if (!Number.isInteger(id)) return NextResponse.json({ error: 'Invalid media id.' }, { status: 400 });
  const url = `/api/media/${id}`;
  const [variantRows, bannerRows, pageRows, settingRows] = await Promise.all([
    db.select({ images: productVariants.images, video: productVariants.video, videoPoster: productVariants.videoPoster }).from(productVariants),
    db.select({ image: banners.image, mobileImage: banners.mobileImage }).from(banners),
    db.select({ image: contentPages.image, sections: contentPages.sections }).from(contentPages),
    db.select({ value: settings.value }).from(settings),
  ]);
  const used = variantRows.some(r => (r.images ?? []).includes(url) || r.videoPoster === url || r.video === `/api/video/${id}`) || bannerRows.some(r => r.image === url || r.mobileImage === url) || pageRows.some(r => r.image === url || JSON.stringify(r.sections ?? []).includes(url)) || settingRows.some(r => JSON.stringify(r.value ?? {}).includes(url));
  const [campaign] = await db.select({ id: waCampaigns.id }).from(waCampaigns).where(eq(waCampaigns.image, url)).limit(1);
  if (used || campaign) return NextResponse.json({ error: 'This image is currently used by storefront content. Remove its references before deleting it.' }, { status: 409 });
  const deleted = await db.delete(media).where(eq(media.id,id)).returning({ id: media.id });
  if (!deleted.length) return NextResponse.json({ error: 'Media not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

// Phone photos are often several MB. Storing a web-sized copy keeps the database small
// and every later read fast. Animated GIFs are kept as they are.
const OPTIMISABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
async function optimiseUpload(original: Buffer, type: string) {
  if (!OPTIMISABLE.has(type)) return { data: original, mimeType: type };
  try {
    const sharp = (await import('sharp')).default;
    const image = sharp(original, { failOn: 'none' }).rotate();
    const { width = 0 } = await image.metadata();
    if (original.length <= 400 * 1024 && width <= 2000) return { data: original, mimeType: type };
    const data = await image.resize({ width: 2000, withoutEnlargement: true }).webp({ quality: 85 }).toBuffer();
    return data.length < original.length ? { data, mimeType: 'image/webp' } : { data: original, mimeType: type };
  } catch {
    return { data: original, mimeType: type };
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireAdminSection('storefront', 'manage'))) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  try {
    const form = await request.formData();
    const files = form.getAll('files').filter((entry): entry is File => entry instanceof File);
    if (!files.length) return NextResponse.json({ error: 'Choose at least one image to upload.' }, { status: 400 });
    if (files.length > 12) return NextResponse.json({ error: 'Upload up to 12 images at a time.' }, { status: 400 });
    const urls: string[] = [];
    for (const file of files) {
      const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif']);
      if (!allowedTypes.has(file.type)) return NextResponse.json({ error: `${file.name} is not a supported image. Please use JPG, PNG, WebP, AVIF or GIF.` }, { status: 400 });
      if (file.size > MAX_BYTES) return NextResponse.json({ error: `${file.name} is larger than 8 MB.` }, { status: 400 });
      const { data, mimeType } = await optimiseUpload(Buffer.from(await file.arrayBuffer()), file.type);
      const [row] = await db.insert(media).values({ filename: file.name.slice(0, 200), mimeType, size: data.length, data }).returning({ id: media.id });
      urls.push(`/api/media/${row.id}`);
    }
    return NextResponse.json({ urls }, { status: 201 });
  } catch (error) { console.error('Upload failed', error); return NextResponse.json({ error: 'The upload failed. Please try again.' }, { status: 500 }); }
}
