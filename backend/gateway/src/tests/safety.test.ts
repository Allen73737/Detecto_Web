import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp } from './helpers.js';

const SUFFIX = '1E4C9B93F3F0682250B6CF8331B7EE68FD8'; // SHA-1("password") minus the 5-char prefix

describe('POST /api/v1/safety/pwned-range', () => {
  afterEach(() => vi.restoreAllMocks());

  it('forwards only the 5-character prefix and drops padding entries', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(`${SUFFIX}:52256179\r\n0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n`, {
        status: 200,
      }),
    );
    const res = await request(buildTestApp())
      .post('/api/v1/safety/pwned-range')
      .send({ prefix: '5baa6' });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.prefix).toBe('5BAA6');
    expect(res.body.entries).toEqual([[SUFFIX, 52256179]]);
    expect(String(spy.mock.calls[0]?.[0])).toBe('https://api.pwnedpasswords.com/range/5BAA6');
  });

  it('rejects anything that is not a 5-hex-character prefix', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    for (const prefix of ['password', '5baa61e4c9', 'zzzzz', '']) {
      const res = await request(buildTestApp()).post('/api/v1/safety/pwned-range').send({ prefix });
      expect(res.status).toBe(422);
    }
    expect(spy).not.toHaveBeenCalled();
  });

  it('is unavailable when the feature flag is off', async () => {
    const app = buildTestApp({ env: { PWNED_PASSWORDS_ENABLED: 'false' } });
    const res = await request(app).post('/api/v1/safety/pwned-range').send({ prefix: '5BAA6' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('FEATURE_DISABLED');
  });

  it('reports an upstream failure instead of "not found"', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('offline'));
    const res = await request(buildTestApp())
      .post('/api/v1/safety/pwned-range')
      .send({ prefix: '5BAA6' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('UPSTREAM_UNAVAILABLE');
  });
});
