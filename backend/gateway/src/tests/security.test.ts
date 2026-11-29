import { describe, expect, it } from 'vitest';
import { detectType } from '../lib/fileType.js';
import { isBlockedAddress, safePostJson, validateTargetUrl } from '../lib/ssrfGuard.js';
import { redactText } from '../lib/util.js';
import { inspectZip } from '../lib/zipInspect.js';
import { sanitizeFilename } from '../middleware/uploadValidation.js';
import { fakeZip } from './helpers.js';

const LIMITS = { maxEntries: 500, maxTotalBytes: 50 * 1024 * 1024, maxRatio: 100 };

describe('SSRF guard (webhooks)', () => {
  it.each([
    '127.0.0.1',
    '10.1.2.3',
    '172.20.0.1',
    '192.168.0.10',
    '169.254.169.254',
    '100.64.1.1',
    '0.0.0.0',
    '::1',
    'fd00::1',
    'fe80::1',
    '::ffff:127.0.0.1',
  ])('blocks %s', (ip) => expect(isBlockedAddress(ip)).toBe(true));

  it('allows public addresses', () => {
    expect(isBlockedAddress('8.8.8.8')).toBe(false);
    expect(isBlockedAddress('2606:4700:4700::1111')).toBe(false);
  });

  it.each([
    'http://localhost/hook',
    'http://169.254.169.254/latest',
    'ftp://example.com/',
    'http://user:pw@example.com/',
    'http://example.com:22/',
    'http://svc.internal/',
  ])('rejects %s', (url) => expect(() => validateTargetUrl(url)).toThrow());

  it('does not send to hostnames resolving to private addresses', async () => {
    const res = await safePostJson('http://localhost.localdomain.invalid/', '{}', {});
    expect(res.status).toBeNull();
    const local = await safePostJson('http://127.0.0.1:8080/', '{}', {});
    expect(local.error).toMatch(/non-public/);
  });
});

describe('upload validation helpers', () => {
  it('detects types by magic bytes', () => {
    expect(detectType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(detectType(Buffer.from('%PDF-1.7'))).toBe('pdf');
    expect(detectType(Buffer.from('From: a@b.com\nSubject: hi'))).toBe('text');
    expect(detectType(Buffer.from([0x4d, 0x5a, 0x90, 0x00]))).toBe(null);
  });

  it('inspects zip central directories', () => {
    expect(inspectZip(fakeZip(1000, 2000), LIMITS).ok).toBe(true);
    expect(inspectZip(fakeZip(10, 10_000_000), LIMITS).reason).toMatch(/ratio/);
    expect(inspectZip(fakeZip(60_000_000, 60_000_000), LIMITS).reason).toMatch(/size/);
    expect(inspectZip(fakeZip(100, 100, 'inner.zip'), LIMITS).reason).toMatch(/nested/);
    expect(inspectZip(Buffer.from('not a zip at all, definitely not'), LIMITS).ok).toBe(false);
  });

  it('sanitises filenames', () => {
    expect(sanitizeFilename('..\\..\\windows\\evil.exe')).toBe('evil.exe');
    expect(sanitizeFilename('.hidden')).toBe('hidden');
    expect(sanitizeFilename('a/b/<script>.png')).toBe('_script_.png');
  });

  it('redacts free text', () => {
    const out = redactText('Contact john@gmail.com or +91 98765 43210, card 4111111111111111');
    expect(out).not.toContain('john@');
    expect(out).toContain('@gmail.com');
    expect(out).not.toContain('98765 43210');
    expect(out).not.toContain('4111111111111111');
  });
});
