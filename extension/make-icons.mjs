// Generates the extension's PNG icons from the Detecto mark (same geometry as
// frontend/public/favicon.svg) without dependencies: each pixel is supersampled against the
// mark's shapes (emerald shield with a gradient, white check).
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

// Shield gradient stops (top-left to bottom-right) and the white check.
const STOPS = [[0, [52, 211, 153]], [0.5, [5, 150, 105]], [1, [6, 78, 59]]];
const WHITE = [255, 255, 255];

// Distance from point to segment.
function seg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// Shield outline "M16 2.5 27 6.6V15.2C27 22 22.5 27.2 16 29.6 9.5 27.2 5 22 5 15.2V6.6Z" as a polygon.
function cubic(p0, p1, p2, p3, n = 24) {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    pts.push([
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}
const SHIELD = [
  [16, 2.5], [27, 6.6], [27, 15.2],
  ...cubic([27, 15.2], [27, 22], [22.5, 27.2], [16, 29.6]),
  ...cubic([16, 29.6], [9.5, 27.2], [5, 22], [5, 15.2]),
  [5, 6.6],
];
function inShield(x, y) {
  let inside = false;
  for (let i = 0, j = SHIELD.length - 1; i < SHIELD.length; j = i++) {
    const [xi, yi] = SHIELD[i], [xj, yj] = SHIELD[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function gradient(x, y) {
  // Project onto the gradient axis (7,3) -> (25,29).
  const ax = 18, ay = 26;
  const t = Math.max(0, Math.min(1, ((x - 7) * ax + (y - 3) * ay) / (ax * ax + ay * ay)));
  for (let i = 1; i < STOPS.length; i++) {
    const [t0, c0] = STOPS[i - 1], [t1, c1] = STOPS[i];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return c0.map((v, n) => v + (c1[n] - v) * k);
    }
  }
  return STOPS[STOPS.length - 1][1];
}
function colourAt(x, y) {
  if (!inShield(x, y)) return null;
  const check = Math.min(seg(x, y, 10.6, 15.8, 14.3, 19.5), seg(x, y, 14.3, 19.5, 21.6, 11.9));
  return check <= 1.5 ? WHITE : gradient(x, y);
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
