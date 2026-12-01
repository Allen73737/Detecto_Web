import { webcrypto } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { pwnedCount, sha1Hex } from '@/lib/pwned';

globalThis.crypto ??= webcrypto as unknown as Crypto;
if (!globalThis.crypto.subtle)
  Object.defineProperty(globalThis.crypto, 'subtle', { value: webcrypto.subtle });

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
describe('breached-password check (k-anonymity)', () => {
  it('hashes locally', async () => {
    expect(await sha1Hex('password')).toBe('5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8');
  });

  it('sends only the 5-character prefix and matches the suffix locally', async () => {
    const range = vi.fn().mockResolvedValue({
      entries: [
        ['0018A45C4D1DEF81644B54AB7F969B88D65', 3],
        ['1E4C9B93F3F0682250B6CF8331B7EE68FD8', 52256179],
      ],
    });
    expect(await pwnedCount('password', range)).toBe(52256179);
    expect(range).toHaveBeenCalledWith('5BAA6');
    expect(JSON.stringify(range.mock.calls)).not.toContain('password');
  });

  it('returns 0 when the suffix is not listed', async () => {
    const range = vi.fn().mockResolvedValue({ entries: [] });
    expect(await pwnedCount('correct horse battery staple 2026', range)).toBe(0);
  });
});
