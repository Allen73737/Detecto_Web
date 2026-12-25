import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { binOf, psi, psiMeaning } from '../lib/monitoring.js';
import { buildTestApp, fakeAi, SESSION, waitForScan } from './helpers.js';

const ADMIN = {
  ADMIN_EMAIL: 'admin@detecto.test',
  ADMIN_PASSWORD: 'admin-password-123',
  JWT_SECRET: 'x'.repeat(40),
};

describe('drift maths', () => {
  it('bins probabilities and scores identical mixes as stable', () => {
    expect([0, 0.05, 0.1, 0.55, 0.99, 1].map(binOf)).toEqual([0, 0, 1, 5, 9, 9]);
    const ref = [500, 50, 20, 10, 10, 10, 10, 20, 50, 320];
    expect(
      psi(
        ref,
        ref.map((n) => n * 3),
      ),
    ).toBeCloseTo(0, 6); // same shape, more traffic
    const shifted = [100, 50, 20, 10, 10, 10, 10, 20, 50, 720];
    expect(psiMeaning(psi(ref, shifted))).toBe('large shift');
    expect(psiMeaning(0.05)).toBe('stable');
  });
});

describe('admin monitoring', () => {
  it('counts scored reports per probability bin (no content) and compares with release', async () => {
    const ai = fakeAi();
    const getJob = ai.getJob.bind(ai);
    ai.getJob = async (id) => {
      const job = await getJob(id);
      return { ...job, report: job.report && { ...job.report, fraudProbability: 0.92 } };
    };
    const call = ai.call.bind(ai);
    ai.call = (async (method: 'GET' | 'POST', path: string, body?: unknown) =>
      path === '/v1/models'
        ? {
            fraudModel: {
              version: 'fraud-test',
              test: { calibration_curve: [90, 2, 1, 1, 1, 1, 1, 1, 1, 1].map((n) => ({ n })) },
            },
          }
        : call(method, path, body)) as typeof ai.call;
    const app = buildTestApp({ ai, env: ADMIN });
    await app.ctx.auth.bootstrapAdmin();
    const scan = await request(app)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', SESSION)
      .send({ text: 'scam text here' });
    await waitForScan(app, scan.body.scanId);
    const [agg] = await app.store.aggregates.find({}, { limit: 1 });
    expect(agg!.fraudHistogram).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ADMIN.ADMIN_EMAIL, password: ADMIN.ADMIN_PASSWORD });
    const res = await request(app)
      .get('/api/v1/admin/monitoring')
      .set('Authorization', `Bearer ${login.body.token as string}`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ model: 'fraud-test', scored: 1, meaning: 'large shift' });
    expect(res.body.note).toMatch(/not yet meaningful/);
    expect((await request(app).get('/api/v1/admin/monitoring')).status).toBe(401);
  });
});
