const zlib = require('zlib');
const { nativeImage } = require('electron');

// Tiny dependency-free PNG encoder so macOS gets a proper menu-bar icon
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

function encodePng(w, h, pixels) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0; // no filter
    pixels.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

// Clawd's shape, in the same unit grid the SVG art uses (idle-look pose):
// a squat rounded torso, four little legs, two side arms, and two eyes.
// The eyes are knocked out (transparent) so the silhouette reads on the menu bar.
const SOLID = [
  [2, 6, 11, 7], // torso
  [3, 12, 1, 3], // legs
  [5, 12, 1, 3],
  [9, 12, 1, 3],
  [11, 12, 1, 3],
  [0, 9, 2, 2], // left arm
  [13, 9, 2, 2], // right arm
];
const EYES = [
  [4, 8, 1, 2],
  [10, 8, 1, 2],
];
const MIN_X = 0;
const MIN_Y = 6;
const ART_W = 15; // 0..15
const ART_H = 9; // 6..15

// Full-resolution clawd icon as an RGBA PNG. Black where the body is, transparent
// elsewhere (and at the eyes), so it works as a macOS template image.
function clawdIconPng() {
  const SCALE = 8; // px per art unit
  const PAD = 2; // units of breathing room on each side
  const W = (ART_W + PAD * 2) * SCALE;
  const H = (ART_H + PAD * 2) * SCALE;
  const offX = PAD * SCALE;
  const offY = PAD * SCALE;
  const px = Buffer.alloc(W * H * 4); // transparent

  const paint = (rects, a) => {
    for (const [rx, ry, rw, rh] of rects) {
      for (let uy = ry; uy < ry + rh; uy++) {
        for (let ux = rx; ux < rx + rw; ux++) {
          for (let sy = 0; sy < SCALE; sy++) {
            for (let sx = 0; sx < SCALE; sx++) {
              const X = offX + (ux - MIN_X) * SCALE + sx;
              const Y = offY + (uy - MIN_Y) * SCALE + sy;
              if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
              const o = (Y * W + X) * 4;
              px[o] = 0;
              px[o + 1] = 0;
              px[o + 2] = 0;
              px[o + 3] = a;
            }
          }
        }
      }
    }
  };

  paint(SOLID, 255); // body opaque black
  paint(EYES, 0); // eyes punched back out
  return { w: W, h: H, png: encodePng(W, H, px) };
}

function trayIcon() {
  const { h, png } = clawdIconPng();
  // Fit to menu-bar height; width follows the aspect ratio. Template image so
  // macOS tints it (dark on a light bar, light on a dark bar).
  const img = nativeImage.createFromBuffer(png).resize({ height: 18, quality: 'best' });
  img.setTemplateImage(true);
  return img;
}

module.exports = { trayIcon, clawdIconPng };
