import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAiClient } from '../services/aiClient.js';
import { buildTestApp, fakeAi } from './helpers.js';

describe('GET /health', () => {
  it('reports ok when the AI service is up', async () => {
    const res = await request(buildTestApp()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.service).toBe('gateway');
    expect(res.body.dependencies.aiService.status).toBe('up');
    expect(res.body.dependencies.database.status).toBe('disabled');
  });

  it('reports degraded (not ok) when the AI service is down', async () => {
    const app = buildTestApp({ ai: fakeAi({ health: { status: 'down', detail: 'unreachable' } }) });
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('degraded');
    expect(res.body.dependencies.aiService.status).toBe('down');
  });

  it('sets security headers and a request id', async () => {
    const res = await request(buildTestApp()).get('/health');
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS allow-list', () => {
  it('allows configured origins', async () => {
    const res = await request(buildTestApp()).get('/health').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('does not allow unknown origins', async () => {
    const res = await request(buildTestApp()).get('/health').set('Origin', 'https://evil.example');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows frontend session, auth, and API key headers on preflight', async () => {
    const res = await request(buildTestApp())
      .options('/api/v1/analyze')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-detecto-session,authorization');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
    expect(res.headers['access-control-allow-headers']).toContain('X-Detecto-Session');
    expect(res.headers['access-control-allow-headers']).toContain('Authorization');
    expect(res.headers['access-control-allow-headers']).toContain('X-API-Key');
  });
});

describe('aiClient (real HTTP)', () => {
  let server: Server;
  let baseUrl: string;
  const seen: { token?: string } = {};

  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.token = req.headers['x-internal-token'] as string | undefined;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ok', service: 'ai-service' }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

  it('returns up for a healthy service', async () => {
    const result = await createAiClient(baseUrl, 2000).checkHealth('test-id');
    expect(result.status).toBe('up');
  });

  it('sends the internal token on API calls', async () => {
    await createAiClient(baseUrl, 2000, 'internal-secret').call('GET', '/v1/models');
    expect(seen.token).toBe('internal-secret');
  });

  it('returns down when the service is unreachable', async () => {
    const result = await createAiClient('http://127.0.0.1:1', 500).checkHealth();
    expect(result.status).toBe('down');
  });
});
