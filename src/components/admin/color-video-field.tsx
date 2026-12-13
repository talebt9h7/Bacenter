'use client';
import { useRef, useState } from 'react';
import { Copy, Film, LoaderCircle, Trash2 } from 'lucide-react';

/** Takes a still from the start of the video for its cover image (null if the browser can't). */
async function captureCover(file: File): Promise<Blob | null> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
    await new Promise<void>((resolve, reject) => { video.onloadeddata = () => resolve(); video.onerror = () => reject(new Error('load')); setTimeout(() => reject(new Error('timeout')), 8000); });
    await new Promise<void>(resolve => { video.onseeked = () => resolve(); video.currentTime = Math.min(0.3, (video.duration || 1) / 2); setTimeout(resolve, 3000); });
    const width = Math.min(1280, video.videoWidth || 0), height = Math.round(width * ((video.videoHeight || 1) / (video.videoWidth || 1)));
    if (!width || !height) return null;
    const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
    canvas.getContext('2d')?.drawImage(video, 0, 0, width, height);
    return await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  } catch { return null; }
  finally { URL.revokeObjectURL(url); }
}

/**
 * The colour's gallery video: shown on the product page as the second slide, after the main photo.
 * One video per colour (with sizes, every size of the colour shares it).
 */
export function ColorVideoField({ video, poster, ar, colorName, otherColors, onChange, onApplyAll, onMessage }: {
  video: string; poster: string; ar: boolean; colorName: string; otherColors: number;
  onChange: (next: { video: string; videoPoster: string }) => void;
  onApplyAll: () => void;
  onMessage: (text: string, error: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const L = (a: string, e: string) => (ar ? a : e);
  async function upload(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const form = new FormData(); form.append('file', file);
      const response = await fetch('/api/admin/products/video', { method: 'POST', body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || L('ما انرفع الفيديو.', 'The video did not upload.'));
      let cover = '';
      const still = await captureCover(file);
      if (still) {
        const coverForm = new FormData(); coverForm.append('files', new File([still], 'video-cover.jpg', { type: 'image/jpeg' }));
        const res = await fetch('/api/admin/media', { method: 'POST', body: coverForm });
        const body = await res.json().catch(() => ({}));
        if (res.ok && Array.isArray(body.urls) && body.urls[0]) cover = body.urls[0];
      }
      onChange({ video: data.video, videoPoster: cover });
      onMessage(L('انرفع الفيديو. اضغط "حفظ التغييرات" حتى يطلع بالمتجر.', 'Video uploaded. Save the product to show it in the store.'), false);
    } catch (error) {
      onMessage(error instanceof Error ? error.message : L('ما انرفع الفيديو.', 'The video did not upload.'), true);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }
  return <div className="admin-color-video">
    <div className="admin-color-video-head">
      <h4><Film size={15} aria-hidden="true" /> {L('فيديو', 'Video for')} {colorName || L('هذا اللون', 'this color')}</h4>
      <div className="admin-color-video-actions">
        <input ref={input} type="file" accept="video/mp4,video/webm" hidden onChange={e => void upload(e.target.files?.[0])} />
        <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? <LoaderCircle size={14} className="spin" /> : <Film size={14} />} {video ? L('تبديل الفيديو', 'Replace video') : L('إضافة فيديو', 'Add video')}</button>
        {video && otherColors > 0 && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm" onClick={onApplyAll} title={L('يتحط على كل لون ما عنده فيديو', 'Adds it to every colour without a video')}><Copy size={14} /> {L('لكل الألوان بدون فيديو', 'Use for colours without one')}</button>}
        {video && <button type="button" className="admin-btn admin-btn-ghost admin-btn-sm admin-color-video-remove" onClick={() => onChange({ video: '', videoPoster: '' })}><Trash2 size={14} /> {L('حذف', 'Remove')}</button>}
      </div>
    </div>
    {video
      ? <div className="admin-color-video-body">
          <video src={video} poster={poster || undefined} muted loop playsInline autoPlay preload="metadata" aria-label={L('معاينة الفيديو', 'Video preview')} />
          <p className="admin-hint">{L('يطلع بصفحة المنتج كثاني عنصر بعد الصورة الرئيسية، يشتغل لوحده بدون صوت ويعيد نفسه.', 'Shown on the product page as the second slide, after the main photo. It plays muted and loops.')}</p>
        </div>
      : <p className="admin-hint">{L('اختياري. فيديو قصير 6 إلى 12 ثانية بنفس مقاس الصور، بدون صوت، MP4 لحد 4 ميغا. يطلع بالمعرض بعد الصورة الرئيسية.', 'Optional. A short 6–12 s clip in the same shape as the photos, no sound, MP4 up to 4 MB. It appears after the main photo.')}</p>}
  </div>;
}
