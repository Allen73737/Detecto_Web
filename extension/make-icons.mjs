// Generates the extension's PNG icons from the Detecto mark (same geometry as
// frontend/public/favicon.svg) without dependencies: each pixel is supersampled against the
// mark's shapes (the D of Detecto drawn as an eye).
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// Colours: deep tile, emerald gradient D, emerald iris, pale pupil with a dark catch-light.
const TILE = [6, 21, 15];
const STOPS = [[0, [110, 231, 183]], [0.45, [16, 185, 129]], [1, [4, 120, 87]]];
const IRIS = [16, 185, 129];
const PUPIL = [236, 253, 245];

function seg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// Distance to the D's bowl: the right half of an ellipse centred (15.5, 16), rx 11, ry 10.5.
function bowl(px, py) {
  if (px < 15.5) return Math.min(Math.hypot(px - 15.5, py - 5.5), Math.hypot(px - 15.5, py - 26.5));
  const k = Math.hypot((px - 15.5) / 11, (py - 16) / 10.5);
  return Math.abs(k - 1) * 10.6;
}
function inTile(x, y) {
  const r = 8, cx = Math.min(Math.max(x, r), 32 - r), cy = Math.min(Math.max(y, r), 32 - r);
  return x >= 0 && y >= 0 && x <= 32 && y <= 32 && Math.hypot(x - cx, y - cy) <= r;
}
function gradient(x, y) {
  const ax = 18, ay = 22;
  const t = Math.max(0, Math.min(1, ((x - 8) * ax + (y - 5) * ay) / (ax * ax + ay * ay)));
  for (let i = 1; i < STOPS.length; i++) {
    const [t0, c0] = STOPS[i - 1], [t1, c1] = STOPS[i];
    if (t <= t1) return c0.map((v, n) => v + (c1[n] - v) * ((t - t0) / (t1 - t0)));
  }
  return STOPS[STOPS.length - 1][1];
}
function colourAt(x, y) {
  if (!inTile(x, y)) return null;
  const d = Math.min(seg(x, y, 8, 5.5, 15.5, 5.5), seg(x, y, 8, 5.5, 8, 26.5), seg(x, y, 8, 26.5, 15.5, 26.5), bowl(x, y));
  if (d <= 1.7) return gradient(x, y);
  const r = Math.hypot(x - 16.4, y - 16);
  if (Math.abs(r - 5.6) <= 0.8) return IRIS;
  if (Math.hypot(x - 17.5, y - 14.9) <= 0.9) return TILE;
  if (r <= 2.9) return PUPIL;
  return TILE;
}

// maskable: full-bleed tile with the mark shrunk into Android's 80% safe zone.
function png(size, maskable = false) {
  const N = 4; // supersampling per axis
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++)
        for (let sx = 0; sx < N; sx++) {
          const u = ((x + (sx + 0.5) / N) * 32) / size, v = ((y + (sy + 0.5) / N) * 32) / size;
          const c = maskable ? colourAt(16 + (u - 16) / 0.8, 16 + (v - 16) / 0.8) ?? TILE : colourAt(u, v);
          if (!c) continue;
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = a ? Math.round(r / a) : 0;
      raw[i + 1] = a ? Math.round(g / a) : 0;
      raw[i + 2] = a ? Math.round(b / a) : 0;
      raw[i + 3] = Math.round((a / (N * N)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
mkdirSync(new URL('./icons/', import.meta.url), { recursive: true });
for (const s of [16, 48, 128]) writeFileSync(new URL(`./icons/icon${s}.png`, import.meta.url), png(s));
// Installable web app (PWA) icons for the frontend.
const web = new URL('../frontend/public/icons/', import.meta.url);
mkdirSync(web, { recursive: true });
for (const s of [192, 512]) writeFileSync(new URL(`icon-${s}.png`, web), png(s));
writeFileSync(new URL('maskable-512.png', web), png(512, true));
writeFileSync(new URL('apple-touch-icon.png', web), png(180, true));
console.log('icons written');
