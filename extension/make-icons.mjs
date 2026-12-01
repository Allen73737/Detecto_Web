// Generates the extension's PNG icons from the Detecto mark (same geometry as
// frontend/public/favicon.svg) without dependencies: each pixel is supersampled against the
// mark's shapes (rounded tile, "D" lens with handle, check).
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

const INK = [23, 20, 17];
const PAPER = [243, 240, 234];
const SIGNAL = [52, 211, 153];

// Distance from point to segment.
function seg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// Distance from point to the right half of a circle (the D's bowl).
function halfRing(px, py, cx, cy, r) {
  if (px >= cx) return Math.abs(Math.hypot(px - cx, py - cy) - r);
  return Math.min(Math.hypot(px - cx, py - (cy - r)), Math.hypot(px - cx, py - (cy + r)));
}
function inTile(x, y) {
  const r = 7, cx = Math.min(Math.max(x, r), 32 - r), cy = Math.min(Math.max(y, r), 32 - r);
  return x >= 0 && y >= 0 && x <= 32 && y <= 32 && Math.hypot(x - cx, y - cy) <= r;
}
function colourAt(x, y) {
  if (!inTile(x, y)) return null;
  const check = Math.min(seg(x, y, 12.1, 15.3, 14.3, 17.5), seg(x, y, 14.3, 17.5, 18.4, 12.9));
  if (check <= 1.3) return SIGNAL;
  const d = Math.min(
    seg(x, y, 8.8, 7.5, 8.8, 22.5),
    seg(x, y, 8.8, 22.5, 14.3, 22.5),
    seg(x, y, 8.8, 7.5, 14.3, 7.5),
    halfRing(x, y, 14.3, 15, 7.5),
    seg(x, y, 19.7, 20.4, 23.6, 24.3),
  );
  return d <= 1.5 ? PAPER : INK;
}

function png(size) {
  const N = 4; // supersampling per axis
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < N; sy++)
        for (let sx = 0; sx < N; sx++) {
          const c = colourAt(((x + (sx + 0.5) / N) * 32) / size, ((y + (sy + 0.5) / N) * 32) / size);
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
console.log('icons written');
