import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { Detecto, DetectoError, verifyWebhook } from './index.js';

const REPORT = { id: 'r1', verdict: 'critical', riskScore: 91, fraudProbability: null };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('analyzeText waits and sends the API key', async () => {
  let seen;
  const client = new Detecto({
    apiKey: 'dk_live_x',
    baseUrl: 'http://api.test/',
    fetch: async (url, init) => {
      seen = { url: String(url), init };
      return json(200, { scan: { id: 's1' }, report: REPORT });
    },
  });
  const r = await client.analyzeText('share OTP');
  assert.equal(r.verdict, 'critical');
  assert.equal(seen.url, 'http://api.test/api/v1/analyze/text?wait=true');
  assert.equal(seen.init.headers['X-API-Key'], 'dk_live_x');
});

test('polls when the server returns 202', async () => {
  const paths = [];
  const client = new Detecto({
    apiKey: 'k',
    fetch: async (url) => {
      const p = new URL(url).pathname;
      paths.push(p);
      if (p.startsWith('/api/v1/analyze')) return json(202, { scan: { id: 's1' } });
      if (p === '/api/v1/api/scans/s1') return json(200, { status: 'done', reportId: 'r1' });
      return json(200, REPORT);
    },
  });
  assert.equal((await client.analyzeUrl('http://x.test')).id, 'r1');
  assert.equal(paths.at(-1), '/api/v1/api/reports/r1');
});

test('raises DetectoError with the standard error shape', async () => {
  const client = new Detecto({ apiKey: 'k', fetch: async () => json(403, { error: { code: 'INSUFFICIENT_SCOPE', message: 'no', requestId: 'q' } }) });
  await assert.rejects(client.history(), (e) => e instanceof DetectoError && e.code === 'INSUFFICIENT_SCOPE' && e.status === 403);
});

test('verifyWebhook checks the HMAC signature', async () => {
  const body = Buffer.from('{"event":"scan.completed"}');
  const sig = 'sha256=' + createHmac('sha256', 's3cret').update(body).digest('hex');
  assert.equal(await verifyWebhook('s3cret', body, sig), true);
  assert.equal(await verifyWebhook('nope', body, sig), false);
});
