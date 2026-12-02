// Generates the app/tray icon as PNG at runtime (no binary assets needed).
const zlib = require('zlib');

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const r = size * 0.22;
  const cover = (x, y) => {
    // signed distance to rounded rect, used for anti-aliasing
    const qx = Math.abs(x - size / 2) - (size / 2 - r);
    const qy = Math.abs(y - size / 2) - (size / 2 - r);
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    return Math.max(0, Math.min(1, 0.5 - d));
  };
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const px = x + 0.5, py = y + 0.5;
      const t = (px + py) / (2 * size);
      let R = 255, G = Math.round(70 + 110 * t), B = Math.round(90 - 40 * t);
      // two white diagonal flare bars
      const u = (px - py) / size; // -1..1
      const v = (px + py) / size;
      const bar = (c, w) => Math.max(0, Math.min(1, (w - Math.abs(u - c)) * size * 0.6));
      const inBand = v > 0.55 && v < 1.45 ? 1 : 0;
      const white = Math.max(bar(-0.18, 0.09), bar(0.18, 0.09)) * inBand;
      R = Math.round(R + (255 - R) * white);
      G = Math.round(G + (255 - G) * white);
      B = Math.round(B + (255 - B) * white);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = R;
      raw[o + 1] = G;
      raw[o + 2] = B;
      raw[o + 3] = Math.round(255 * cover(px, py));
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

module.exports = { png };
