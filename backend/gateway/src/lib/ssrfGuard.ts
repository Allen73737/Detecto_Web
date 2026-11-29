import { lookup as dnsLookup, type LookupAddress } from 'node:dns';
import { isIP } from 'node:net';
import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';

/**
 * SSRF guard for gateway-initiated requests (webhooks). The DNS lookup used for the actual
 * connection is replaced by a validating lookup, so the address that is checked is the
 * address that is connected to (no DNS-rebinding gap). Redirects are never followed.
 */
export class SsrfBlockedError extends Error {}

function v4ToInt(ip: string): number {
  return ip.split('.').reduce((acc, o) => (acc << 8) + Number(o), 0) >>> 0;
}

const V4_BLOCKS: [string, number][] = [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
];

export function isBlockedAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const n = v4ToInt(ip);
    return V4_BLOCKS.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (n & mask) === (v4ToInt(base) & mask);
    });
  }
  const lower = ip.toLowerCase();
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped?.[1]) return isBlockedAddress(mapped[1]);
  return (
    lower === '::' ||
    lower === '::1' ||
    /^f[cd]/.test(lower) || // unique local
    /^fe[89ab]/.test(lower) || // link-local
    /^ff/.test(lower) || // multicast
    lower.startsWith('64:ff9b:') ||
    lower.startsWith('2001:db8')
  );
}

export function validateTargetUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SsrfBlockedError('invalid URL');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new SsrfBlockedError('scheme not allowed');
  if (url.username || url.password) throw new SsrfBlockedError('credentials in URL not allowed');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || /\.(localhost|local|internal)$/.test(host))
    throw new SsrfBlockedError('internal hostname');
  if (isIP(host) && isBlockedAddress(host)) throw new SsrfBlockedError('non-public address');
  if (url.port && !['80', '443', '8080', '8443'].includes(url.port))
    throw new SsrfBlockedError('port not allowed');
  return url;
}

type LookupCb = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

export function guardedLookup(
  hostname: string,
  options: { all?: boolean },
  callback: LookupCb,
): void {
  dnsLookup(hostname, { all: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => isBlockedAddress(a.address));
    if (bad || list.length === 0) {
      return callback(new SsrfBlockedError('destination resolves to a non-public address'), '', 0);
    }
    if (options.all) return callback(null, list);
    return callback(null, list[0]!.address, list[0]!.family);
  });
}

export interface PostResult {
  status: number | null;
  error?: string;
}

/** POST JSON to a user-supplied URL with SSRF protection, a timeout, and no redirects. */
export function safePostJson(
  rawUrl: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs = 5000,
): Promise<PostResult> {
  let url: URL;
  try {
    url = validateTargetUrl(rawUrl);
  } catch (e) {
    return Promise.resolve({ status: null, error: (e as Error).message });
  }
  const req = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise((resolve) => {
    const r = req(
      url,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(body),
          ...headers,
        },
        lookup: guardedLookup as never,
        timeout: timeoutMs,
      },
      (res) => {
        res.resume();
        resolve({ status: res.statusCode ?? null });
      },
    );
    r.on('timeout', () => r.destroy(new Error('timeout')));
    r.on('error', (e) => resolve({ status: null, error: e.message }));
    r.end(body);
  });
}
