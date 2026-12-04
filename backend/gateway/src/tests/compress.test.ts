import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { compressJson } from '../middleware/compressJson.js';
import { buildTestApp, SESSION, waitForScan } from './helpers.js';

function app() {
  const a = express();
  a.use(compressJson());
  a.get('/big', (_req, res) =>
    res.json({ items: Array.from({ length: 400 }, (_, i) => `entry ${i}`) }),
  );
  a.get('/small', (_req, res) => res.json({ ok: true }));
  return a;
}

describe('JSON compression', () => {
  it('uses brotli when offered and shrinks large bodies', async () => {
    const res = await request(app()).get('/big').set('Accept-Encoding', 'gzip, br');
    expect(res.headers['content-encoding']).toBe('br');
    expect(res.headers.vary).toMatch(/Accept-Encoding/);
    expect(res.body.items).toHaveLength(400); // decoded by the client
    const plainBytes = JSON.stringify(res.body).length;
    expect(Number(res.headers['content-length'])).toBeLessThan(plainBytes / 3);
  });

  it('falls back to gzip, and leaves small or unaccepted responses alone', async () => {
    const gz = await request(app()).get('/big').set('Accept-Encoding', 'gzip');
    expect(gz.headers['content-encoding']).toBe('gzip');
    expect(gz.body.items).toHaveLength(400); // supertest decodes gzip
    const small = await request(app()).get('/small').set('Accept-Encoding', 'br');
    expect(small.headers['content-encoding']).toBeUndefined();
    const none = await request(app()).get('/big').set('Accept-Encoding', 'identity');
    expect(none.headers['content-encoding']).toBeUndefined();
  });

  it('compresses real reports from the gateway', async () => {
    const gw = buildTestApp();
    const scan = await request(gw)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', SESSION)
      .send({ text: 'Share your OTP now' });
    const { reportId } = await waitForScan(gw, scan.body.scanId);
    const res = await request(gw).get(`/api/v1/reports/${reportId}`).set('Accept-Encoding', 'gzip');
    expect(res.headers['content-encoding']).toBe('gzip');
    expect(res.body.id).toBe(reportId);
  });
});
