import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';
import { buildTestApp } from './helpers.js';

describe('standard error shape', () => {
  it('returns NOT_FOUND with a request id for unknown routes', async () => {
    const res = await request(buildTestApp()).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: expect.any(String),
        requestId: res.headers['x-request-id'],
      },
    });
  });

  it('rejects malformed JSON without leaking a stack trace', async () => {
    const res = await request(buildTestApp())
      .post('/api/v1/anything')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.(js|ts):\d+/);
  });

  it('rate limits /api routes with the standard error shape', async () => {
    const app = buildTestApp({ env: { RATE_LIMIT_MAX: '2' } });
    await request(app).get('/api/v1/x');
    await request(app).get('/api/v1/x');
    const res = await request(app).get('/api/v1/x');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
  });

  it('does not count scan-status polling against the fair-use budget', async () => {
    const app = buildTestApp({ env: { RATE_LIMIT_MAX: '2' } });
    for (let i = 0; i < 5; i++) {
      expect((await request(app).get('/api/v1/scans/abc')).status).toBe(404);
    }
  });
});

describe('loadEnv', () => {
  it('rejects invalid config without echoing values', () => {
    expect(() => loadEnv({ AI_SERVICE_URL: 'not a url secret123' })).toThrowError(/AI_SERVICE_URL/);
    expect(() => loadEnv({ AI_SERVICE_URL: 'not a url secret123' })).not.toThrowError(/secret123/);
  });
});
