import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { summarise, susScore } from '../lib/study.js';
import { buildTestApp } from './helpers.js';

const ADMIN = {
  ADMIN_EMAIL: 'admin@detecto.test',
  ADMIN_PASSWORD: 'admin-password-123',
  JWT_SECRET: 'x'.repeat(40),
};
const BEST = [5, 1, 5, 1, 5, 1, 5, 1, 5, 1];
const ANSWER = {
  sus: BEST,
  helpful: 5,
  trust: 4,
  tasks: { t1: 'correct', t2: 'correct', t3: 'incorrect' },
  experience: 'medium',
  device: 'phone',
};

describe('usability study', () => {
  it('scores the System Usability Scale the standard way', () => {
    expect(susScore(BEST)).toBe(100);
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
    expect(susScore(Array(10).fill(3))).toBe(50);
    expect(() => susScore([1, 2])).toThrow();
    const s = summarise([
      { sus: BEST, helpful: 5, trust: 4, tasks: { t1: 'correct' } },
      { sus: Array(10).fill(3), helpful: 3, trust: 2, tasks: { t1: 'incorrect' } },
    ]);
    expect(s.sus?.mean).toBe(75);
    expect(s.susVerdict).toBe('above average');
    expect(s.tasks.t1).toEqual({ correct: 1, n: 2 });
  });

  it('records anonymous answers only and shows results to analysts only', async () => {
    const app = buildTestApp({ env: ADMIN });
    await app.ctx.auth.bootstrapAdmin();
    expect((await request(app).post('/api/v1/study/responses').send(ANSWER)).status).toBe(201);
    const named = await request(app)
      .post('/api/v1/study/responses')
      .send({ ...ANSWER, name: 'Asha' });
    expect(named.status).toBe(422); // no extra fields, so no names or free text
    expect(
      (
        await request(app)
          .post('/api/v1/study/responses')
          .send({ ...ANSWER, sus: [5] })
      ).status,
    ).toBe(422);
    expect((await request(app).get('/api/v1/admin/study')).status).toBe(401);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ADMIN.ADMIN_EMAIL, password: ADMIN.ADMIN_PASSWORD });
    const res = await request(app)
      .get('/api/v1/admin/study')
      .set('Authorization', `Bearer ${login.body.token as string}`);
    expect(res.body).toMatchObject({ participants: 1, sus: { mean: 100 }, devices: { phone: 1 } });
  });
});
