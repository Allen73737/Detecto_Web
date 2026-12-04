import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp } from './helpers.js';

const ADMIN = {
  ADMIN_EMAIL: 'admin@detecto.test',
  ADMIN_PASSWORD: 'admin-password-123',
  JWT_SECRET: 'x'.repeat(40),
};

type App = ReturnType<typeof buildTestApp>;

async function login(app: App, email: string, password: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return `Bearer ${res.body.token as string}`;
}

async function createUser(app: App, admin: string, email: string) {
  const res = await request(app)
    .post('/api/v1/admin/users')
    .set('Authorization', admin)
    .send({ email, password: 'member-password-1', role: 'user' });
  expect(res.status).toBe(201);
  return res.body.id as string;
}

describe('organisations', () => {
  it('shares cases between members of the same organisation only', async () => {
    const app = buildTestApp({ env: ADMIN });
    await app.ctx.auth.bootstrapAdmin();
    const admin = await login(app, ADMIN.ADMIN_EMAIL, ADMIN.ADMIN_PASSWORD);

    const org = await request(app)
      .post('/api/v1/admin/orgs')
      .set('Authorization', admin)
      .send({ name: 'Fraud desk' });
    expect(org.status).toBe(201);
    const dup = await request(app)
      .post('/api/v1/admin/orgs')
      .set('Authorization', admin)
      .send({ name: 'fraud DESK' });
    expect(dup.status).toBe(409);

    const aId = await createUser(app, admin, 'a@team.test');
    const bId = await createUser(app, admin, 'b@team.test');
    await createUser(app, admin, 'outsider@other.test');
    for (const id of [aId, bId]) {
      const p = await request(app)
        .patch(`/api/v1/admin/users/${id}`)
        .set('Authorization', admin)
        .send({ orgId: org.body.id });
      expect(p.status).toBe(200);
      expect(p.body.orgId).toBe(org.body.id);
    }
    const bad = await request(app)
      .patch(`/api/v1/admin/users/${aId}`)
      .set('Authorization', admin)
      .send({ orgId: 'no-such-org' });
    expect(bad.status).toBe(404);

    const a = await login(app, 'a@team.test', 'member-password-1');
    const b = await login(app, 'b@team.test', 'member-password-1');
    const outsider = await login(app, 'outsider@other.test', 'member-password-1');

    const me = await request(app).get('/api/v1/auth/me').set('Authorization', b);
    expect(me.body.org).toEqual({ id: org.body.id, name: 'Fraud desk' });

    const c = await request(app)
      .post('/api/v1/cases')
      .set('Authorization', a)
      .send({ title: 'Shared investigation' });
    expect(c.status).toBe(201);
    expect(c.body.shared).toBe(true);

    // Teammate sees and can open it; an outsider cannot.
    const list = await request(app).get('/api/v1/cases').set('Authorization', b);
    expect(list.body.items.map((x: { id: string }) => x.id)).toContain(c.body.id);
    expect(
      (await request(app).get(`/api/v1/cases/${c.body.id}`).set('Authorization', b)).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/v1/cases/${c.body.id}`).set('Authorization', outsider)).status,
    ).toBe(404);
    const outList = await request(app).get('/api/v1/cases').set('Authorization', outsider);
    expect(outList.body.items).toHaveLength(0);

    const orgs = await request(app).get('/api/v1/admin/orgs').set('Authorization', admin);
    expect(orgs.body.items[0]).toMatchObject({ name: 'Fraud desk', members: 2, sharedCases: 1 });

    // Deleting the organisation returns the case to its creator only.
    const del = await request(app)
      .delete(`/api/v1/admin/orgs/${org.body.id}`)
      .set('Authorization', admin);
    expect(del.status).toBe(204);
    expect(
      (await request(app).get(`/api/v1/cases/${c.body.id}`).set('Authorization', b)).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/v1/cases/${c.body.id}`).set('Authorization', a)).status,
    ).toBe(200);
  });

  it('is admin-only', async () => {
    const app = buildTestApp({ env: ADMIN });
    expect((await request(app).get('/api/v1/admin/orgs')).status).toBe(401);
  });
});
