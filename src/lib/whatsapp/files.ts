import { webmToOgg } from './voice';

/** What staff may send, decided from the file's own bytes; the name and the browser's word are not trusted. */
export const MAX_FILE = 16 * 1024 * 1024;
export type Prepared = { type: 'image' | 'video' | 'audio' | 'document'; mime: string; name: string; data: Buffer; voice?: boolean; seconds?: number };
const DOCS: Record<string, string> = {
  pdf: 'application/pdf', doc: 'application/msword', xls: 'application/vnd.ms-excel', ppt: 'application/vnd.ms-powerpoint', txt: 'text/plain', csv: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const ascii = (b: Buffer, from: number, to: number) => b.subarray(from, to).toString('latin1');
type Box = { type: string; start: number; size: number; head: number };
function boxes(b: Buffer, from = 0, to = b.length): Box[] {
  const out: Box[] = [];
  for (let at = from; at + 8 <= to;) {
    let size = b.readUInt32BE(at), head = 8;
    if (size === 1 && at + 16 <= to) { size = Number(b.readBigUInt64BE(at + 8)); head = 16; } else if (size === 0) size = to - at;
    if (size < head || at + size > to) break;
    out.push({ type: ascii(b, at + 4, at + 8), start: at, size, head });
    at += size;
  }
  return out;
}
/** Phones write a video's index at the end and iPhones label it QuickTime; WhatsApp wants the index first and an MP4 label. The picture and sound are untouched. */
export function readyVideo(source: Buffer): Buffer {
  const b = Buffer.from(source), top = boxes(b), ftyp = top.find(x => x.type === 'ftyp'), moov = top.find(x => x.type === 'moov'), mdat = top.find(x => x.type === 'mdat');
  if (!ftyp || !moov || !mdat) return b;
  for (let at = ftyp.start + ftyp.head; at + 4 <= ftyp.start + ftyp.size; at += 4) if (at !== ftyp.start + ftyp.head + 4 && ascii(b, at, at + 4) === 'qt  ') b.write('mp42', at, 'latin1');
  if (moov.start < mdat.start) return b;
  const index = Buffer.from(b.subarray(moov.start, moov.start + moov.size));
  const walk = (from: number, to: number) => {
    for (const x of boxes(index, from, to)) {
      if (['trak', 'mdia', 'minf', 'stbl'].includes(x.type)) walk(x.start + x.head, x.start + x.size);
      if (x.type !== 'stco' && x.type !== 'co64') continue;
      const wide = x.type === 'co64', count = index.readUInt32BE(x.start + x.head + 4);
      for (let i = 0, at = x.start + x.head + 8; i < count; i++, at += wide ? 8 : 4) {
        const old = wide ? Number(index.readBigUInt64BE(at)) : index.readUInt32BE(at);
        if (old > moov.start) continue; // data after the index does not move
        if (wide) index.writeBigUInt64BE(BigInt(old + moov.size), at); else index.writeUInt32BE(old + moov.size, at);
      }
    }
  };
  walk(moov.head, moov.size);
  const cut = ftyp.start + ftyp.size;
  return Buffer.concat([b.subarray(0, cut), index, b.subarray(cut, moov.start), b.subarray(moov.start + moov.size)]);
}
/** Returns the file ready for Meta, or the reason it cannot be sent. Photos come back as they are: the caller turns them into JPEG. */
export function prepareFile(data: Buffer, rawName: string, voice = false): Prepared | { error: string } {
  const name = rawName.replace(/[\\/\u0000-\u001f]/g, ' ').trim().slice(-120) || 'file', ext = (/\.([a-z0-9]{2,5})$/i.exec(name)?.[1] ?? '').toLowerCase(), base = name.replace(/\.[a-z0-9]{2,5}$/i, '') || 'file';
  if (!data.length) return { error: 'الملف فارغ.' };
  if (data.length > MAX_FILE) return { error: 'الملف أكبر من 16 ميغا، وهذا حد واتساب. صغّره وجرب مرة ثانية.' };
  const h4 = data.subarray(0, 4).toString('hex'), brand = ascii(data, 4, 8) === 'ftyp' ? ascii(data, 8, 12) : '';
  if (h4.startsWith('ffd8ff') || h4 === '89504e47' || ascii(data, 0, 4) === 'GIF8' || (ascii(data, 0, 4) === 'RIFF' && ascii(data, 8, 12) === 'WEBP') || /^(heic|heix|mif1|msf1|avif)$/.test(brand)) return { type: 'image', mime: 'image/jpeg', name: `${base}.jpg`, data };
  if (h4 === '1a45dfa3') {
    const v = webmToOgg(data);
    if (!v) return { error: voice ? 'التسجيل ما انقرا. سجّله مرة ثانية.' : 'هذا النوع من الفيديو ما ينرسل بواتساب. لازم يكون MP4.' };
    if (!voice) return { error: 'هذا النوع من الملفات ما ينرسل بواتساب. لازم يكون MP4.' };
    return { type: 'audio', mime: 'audio/ogg', name: 'voice.ogg', data: v.ogg, voice: true, seconds: v.seconds };
  }
  if (ascii(data, 0, 4) === 'OggS') return data.subarray(0, 64).includes('OpusHead') ? { type: 'audio', mime: 'audio/ogg', name: 'voice.ogg', data, voice: true } : { error: 'ملف الصوت هذا ما يدعمه واتساب.' };
  if (brand) {
    const moov = boxes(data).find(x => x.type === 'moov'), index = moov ? data.subarray(moov.start, moov.start + moov.size) : data.subarray(0, 65536);
    if (!index.includes('vide')) return { type: 'audio', mime: 'audio/mp4', name: `${base}.m4a`, data };
    if (index.includes('hvc1') || index.includes('hev1')) return { error: 'الفيديو مصور بصيغة HEVC وواتساب ما يقبلها. من الآيفون: الإعدادات ← الكاميرا ← الصيغ ← الأكثر توافقاً، وصوّره من جديد.' };
    if (!index.includes('avc1') && !index.includes('avc3')) return { error: 'صيغة الفيديو ما يقبلها واتساب. لازم يكون MP4 عادي (H.264).' };
    return { type: 'video', mime: 'video/mp4', name: `${base}.mp4`, data: readyVideo(data) };
  }
  if (h4.startsWith('494433') || (data[0] === 0xff && (data[1] & 0xe6) === 0xe2)) return { type: 'audio', mime: 'audio/mpeg', name: `${base}.mp3`, data };
  if (data[0] === 0xff && (data[1] & 0xf6) === 0xf0) return { type: 'audio', mime: 'audio/aac', name: `${base}.aac`, data };
  if (ascii(data, 0, 5) === '#!AMR') return { type: 'audio', mime: 'audio/amr', name: `${base}.amr`, data };
  const doc = (ok: string[]) => ok.includes(ext) ? { type: 'document' as const, mime: DOCS[ext], name, data } : null;
  const found = ascii(data, 0, 5) === '%PDF-' ? { type: 'document' as const, mime: DOCS.pdf, name: ext === 'pdf' ? name : `${name}.pdf`, data }
    : h4 === '504b0304' ? doc(['docx', 'xlsx', 'pptx']) : h4 === 'd0cf11e0' ? doc(['doc', 'xls', 'ppt']) : !data.subarray(0, 4096).includes(0) ? doc(['txt', 'csv']) : null;
  return found ?? { error: 'هذا النوع ما ينرسل بواتساب. المسموح: صور، فيديو MP4، صوت، PDF، Word، Excel، PowerPoint.' };
}
