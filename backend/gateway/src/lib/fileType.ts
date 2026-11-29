/**
 * Magic-byte allow-list for uploads. The file extension and client-declared MIME type are
 * ignored: only the bytes decide.
 */
export type AllowedType = 'png' | 'jpeg' | 'gif' | 'webp' | 'bmp' | 'tiff' | 'pdf' | 'zip' | 'text';

const SIGS: [AllowedType, number[]][] = [
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['gif', [0x47, 0x49, 0x46, 0x38]],
  ['bmp', [0x42, 0x4d]],
  ['tiff', [0x49, 0x49, 0x2a, 0x00]],
  ['tiff', [0x4d, 0x4d, 0x00, 0x2a]],
  ['pdf', [0x25, 0x50, 0x44, 0x46, 0x2d]],
  ['zip', [0x50, 0x4b, 0x03, 0x04]],
  ['zip', [0x50, 0x4b, 0x05, 0x06]],
];

function startsWith(buf: Buffer, sig: number[], offset = 0): boolean {
  return sig.every((b, i) => buf[offset + i] === b);
}

function looksLikeText(head: Buffer): boolean {
  if (head.includes(0)) return false;
  try {
    // fatal decoding rejects invalid UTF-8; allow a multibyte char cut at the boundary
    new TextDecoder('utf-8', { fatal: true }).decode(
      head.subarray(0, Math.max(0, head.length - 3)),
    );
    return true;
  } catch {
    return false;
  }
}

export function detectType(head: Buffer): AllowedType | null {
  if (startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8))
    return 'webp';
  for (const [type, sig] of SIGS) if (startsWith(head, sig)) return type;
  if (head.length > 0 && looksLikeText(head)) return 'text'; // .txt, .eml, .html
  return null;
}
