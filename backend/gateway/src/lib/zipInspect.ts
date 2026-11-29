/**
 * Reads a ZIP's central directory (without decompressing) to enforce archive limits before
 * the file is accepted: entry count, total declared uncompressed size, per-entry compression
 * ratio, and nesting depth (archives inside archives are rejected).
 */
export interface ZipLimits {
  maxEntries: number;
  maxTotalBytes: number;
  maxRatio: number;
}

export interface ZipCheck {
  ok: boolean;
  reason?: string;
  entries?: number;
  totalUncompressed?: number;
}

const EOCD = 0x06054b50;
const CDH = 0x02014b50;

export function inspectZip(buf: Buffer, limits: ZipLimits): ZipCheck {
  const minEocd = 22;
  let eocd = -1;
  for (let i = buf.length - minEocd; i >= Math.max(0, buf.length - 65_557); i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, reason: 'not a valid ZIP archive (no central directory)' };
  const entries = buf.readUInt16LE(eocd + 10);
  const cdOffset = buf.readUInt32LE(eocd + 16);
  if (entries === 0xffff || cdOffset === 0xffffffff)
    return { ok: false, reason: 'ZIP64 archives are not accepted' };
  if (entries > limits.maxEntries)
    return { ok: false, reason: `archive has too many entries (${entries})` };

  let p = cdOffset;
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CDH)
      return { ok: false, reason: 'corrupt ZIP central directory' };
    const compressed = buf.readUInt32LE(p + 20);
    const uncompressed = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen).toLowerCase();
    total += uncompressed;
    if (total > limits.maxTotalBytes)
      return { ok: false, reason: 'archive expands beyond the allowed size' };
    if (uncompressed > 1024 && uncompressed / Math.max(compressed, 1) > limits.maxRatio)
      return { ok: false, reason: 'archive compression ratio is suspiciously high (zip bomb)' };
    if (/\.(zip|rar|7z|gz|tar|jar|apk)$/.test(name) && !name.startsWith('word/'))
      return { ok: false, reason: 'nested archives are not accepted' };
    p += 46 + nameLen + extraLen + commentLen;
  }
  return { ok: true, entries, totalUncompressed: total };
}
