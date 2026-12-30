/**
 * WhatsApp shows a recording as a voice note only when it is Ogg/Opus, while browsers record Opus inside WebM.
 * The sound itself is the same, so it is moved from one container to the other without encoding it again.
 */
const MASTERS = new Set([0x18538067, 0x1f43b675, 0x1654ae6b, 0xae, 0xa0]); // Segment, Cluster, Tracks, TrackEntry, BlockGroup
const PRE_SKIP = 312, PAGE_PACKETS = 50;

/** Samples (at 48 kHz) in one Opus packet, read from its first byte (RFC 6716 §3.1). */
export function opusSamples(p: Uint8Array) {
  if (!p.length) return 0;
  const config = p[0] >> 3, code = p[0] & 3;
  const frame = config < 12 ? [480, 960, 1920, 2880][config & 3] : config < 16 ? [480, 960][config & 1] : [120, 240, 480, 960][config & 3];
  return frame * (code === 0 ? 1 : code < 3 ? 2 : (p[1] ?? 0) & 63);
}
function readWebm(b: Buffer) {
  let head: Buffer | null = null, at = 0;
  const packets: Buffer[] = [];
  const vint = (keep: boolean) => {
    const first = b[at]; let len = 1, mask = 0x80;
    while (len <= 8 && !(first & mask)) { len++; mask >>= 1; }
    if (len > 8 || at + len > b.length) throw new Error('bad webm');
    let value = keep ? first : first & (mask - 1), ones = (first & (mask - 1)) === mask - 1;
    for (let i = 1; i < len; i++) { value = value * 256 + b[at + i]; ones &&= b[at + i] === 255; }
    at += len;
    return { value, unknown: ones };
  };
  while (at < b.length) {
    let id: number, size: { value: number; unknown: boolean };
    try { id = vint(true).value; size = vint(false); } catch { break; } // a recording cut off in the middle keeps what it has
    if (MASTERS.has(id)) continue;
    if (size.unknown) throw new Error('bad webm');
    const end = at + size.value;
    if (end > b.length) break;
    if (id === 0x63a2) head = b.subarray(at, end);
    else if (id === 0xa3 || id === 0xa1) { const start = at; vint(false); at += 3; if (b[at - 1] & 6) throw new Error('laced webm'); if (at < end) packets.push(b.subarray(at, end)); at = start; }
    at = end;
  }
  return { head, packets };
}
const CRC = Array.from({ length: 256 }, (_, i) => { let c = i << 24; for (let k = 0; k < 8; k++) c = c & 0x80000000 ? (c << 1) ^ 0x04c11db7 : c << 1; return c >>> 0; });
function page(packets: Uint8Array[], granule: number, seq: number, flags: number) {
  const lacing: number[] = [];
  for (const p of packets) { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); }
  const h = Buffer.alloc(27 + lacing.length);
  h.write('OggS', 0, 'latin1'); h[5] = flags; h.writeBigInt64LE(BigInt(granule), 6); h.writeUInt32LE(0x5552, 14); h.writeUInt32LE(seq, 18); h[26] = lacing.length; h.set(lacing, 27);
  const out = Buffer.concat([h, ...packets]);
  let crc = 0; for (const x of out) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ x) & 255]) >>> 0;
  out.writeUInt32LE(crc, 22);
  return out;
}
/** Returns the Ogg file and its length in seconds, or null when there is no Opus sound inside. */
export function webmToOgg(webm: Buffer): { ogg: Buffer; seconds: number } | null {
  let read: ReturnType<typeof readWebm>;
  try { read = readWebm(webm); } catch { return null; }
  const packets = read.packets.filter(p => p.length < 255 * 200);
  if (!packets.length || (read.head && read.head.subarray(0, 8).toString('latin1') !== 'OpusHead')) return null;
  const head = Buffer.alloc(19), preSkip = read.head && read.head.length >= 12 ? read.head.readUInt16LE(10) || PRE_SKIP : PRE_SKIP;
  // One channel: Meta takes mono only. An Opus decoder mixes the sound down by itself (RFC 7845 §5.1.1).
  head.write('OpusHead', 0, 'latin1'); head[8] = 1; head[9] = 1; head.writeUInt16LE(preSkip, 10); head.writeUInt32LE(48000, 12);
  const vendor = Buffer.from('ur'), tags = Buffer.alloc(8 + 4 + vendor.length + 4);
  tags.write('OpusTags', 0, 'latin1'); tags.writeUInt32LE(vendor.length, 8); vendor.copy(tags, 12);
  const pages = [page([head], 0, 0, 2), page([tags], 0, 1, 0)];
  let samples = 0, seq = 2;
  for (let i = 0; i < packets.length;) {
    const group: Buffer[] = []; let laces = 0;
    while (i < packets.length && group.length < PAGE_PACKETS) { const need = Math.floor(packets[i].length / 255) + 1; if (laces + need > 255) break; laces += need; samples += opusSamples(packets[i]); group.push(packets[i++]); }
    pages.push(page(group, samples, seq++, i >= packets.length ? 4 : 0));
  }
  return { ogg: Buffer.concat(pages), seconds: Math.max(1, Math.round((samples - preSkip) / 48000)) };
}
