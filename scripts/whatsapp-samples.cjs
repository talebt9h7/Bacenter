// Tiny recordings and videos built by hand, so the WhatsApp tests need no files and no ffmpeg.
const el = (id, data) => { const head = Buffer.from(id, 'hex'), size = Buffer.alloc(4); size.writeUInt32BE(0x10000000 | data.length); return Buffer.concat([head, size, data]); };
const open = id => Buffer.concat([Buffer.from(id, 'hex'), Buffer.from('01ffffffffffffff', 'hex')]); // unknown length, as browsers write it
/** `packets` × 20 ms of Opus in WebM, two channels. */
exports.webm = packets => {
  const head = Buffer.alloc(19); head.write('OpusHead'); head[8] = 1; head[9] = 2; head.writeUInt16LE(312, 10); head.writeUInt32LE(48000, 12);
  const track = el('1654ae6b', el('ae', Buffer.concat([el('d7', Buffer.from([1])), el('86', Buffer.from('A_OPUS')), el('63a2', head)]))), out = [el('1a45dfa3', el('4282', Buffer.from('webm'))), open('18538067'), track];
  for (let i = 0; i < packets; i++) { if (i % 50 === 0) out.push(open('1f43b675'), el('e7', Buffer.from([0]))); const p = Buffer.alloc(60 + (i % 7), i); p[0] = (31 << 3) | 4; out.push(el('a3', Buffer.concat([Buffer.from([0x81, 0, i % 50, 0x80]), p]))); }
  return Buffer.concat(out);
};
const box = (type, ...parts) => { const body = Buffer.concat(parts), h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]); };
/** A QuickTime video as an iPhone writes it: the index after the data. */
exports.mp4 = (codec, size) => {
  const ftyp = box('ftyp', Buffer.from('qt  \0\0\2\0qt  ', 'latin1')), data = Buffer.alloc(size, 7); data.write('FRAME', 0);
  const stco = Buffer.alloc(12); stco.writeUInt32BE(1, 4); stco.writeUInt32BE(ftyp.length + 8, 8);
  return Buffer.concat([ftyp, box('mdat', data), box('moov', box('trak', box('mdia', box('hdlr', Buffer.from('\0\0\0\0mhlrvide', 'latin1')), box('minf', box('stbl', box('stsd', Buffer.from(codec)), box('stco', stco))))))]);
};
