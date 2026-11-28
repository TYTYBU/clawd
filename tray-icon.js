const zlib = require('zlib');
const { nativeImage } = require('electron');

// Tiny dependency-free PNG encoder so macOS gets a proper tray icon
// (the repo ships a Windows .ico, which the mac menu bar won't render well).
const CRC_TABLE = (() => {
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
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(size, pixels) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    pixels.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function trayIcon() {
  const S = 44;
  const px = Buffer.alloc(S * S * 4);
  const cx = S / 2 - 0.5;
  const cy = S / 2 - 0.5;
  const r = S / 2 - 3;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.sqrt(dx * dx + dy * dy);
      let R = 0, G = 0, B = 0, A = 0;
      if (d <= r) {
        R = 0xd9; G = 0x77; B = 0x57; A = 255; // Claude coral
        const hi = Math.max(0, 1 - Math.sqrt(dx ** 2 + (dy + r * 0.45) ** 2) / (r * 0.9));
        R = Math.min(255, R + hi * 34);
        G = Math.min(255, G + hi * 28);
        B = Math.min(255, B + hi * 24);
        if (d > r - 1.2) A = Math.round(255 * Math.max(0, r - d + 1.2));
      }
      const o = (y * S + x) * 4;
      px[o] = R; px[o + 1] = G; px[o + 2] = B; px[o + 3] = A;
    }
  }
  return nativeImage.createFromBuffer(encodePng(S, px)).resize({ width: 18, height: 18, quality: 'best' });
}

module.exports = { trayIcon };
