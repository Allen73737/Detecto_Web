import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, SESSION, waitForScan } from './helpers.js';

const ADMIN = {
  ADMIN_EMAIL: 'admin@detecto.test',
  ADMIN_PASSWORD: 'admin-password-123',
  JWT_SECRET: 'x'.repeat(40),
};

async function token(app: ReturnType<typeof buildTestApp>, email: string, password: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  return `Bearer ${res.body.token as string}`;
}

async function makeReport(app: ReturnType<typeof buildTestApp>, session = SESSION) {
  const res = await request(app)
    .post('/api/v1/analyze')
    .set('X-Detecto-Session', session)
    .send({ text: 'scam text here' });
  return (await waitForScan(app, res.body.scanId)).reportId as string;
}

describe('investigation cases', () => {
  it('creates, attaches evidence, runs the assistant and exports', async () => {
    const app = buildTestApp();
    const reportId = await makeReport(app);
    const c = await request(app)
      .post('/api/v1/cases')
      .set('X-Detecto-Session', SESSION)
      .send({ title: 'Job offer from X' });
    expect(c.status).toBe(201);
    const id = c.body.id as string;
    const ev = await request(app)
      .post(`/api/v1/cases/${id}/evidence`)
      .set('X-Detecto-Session', SESSION)
      .send({ reportId });
    expect(ev.status).toBe(201);
    expect(ev.body.entities.length).toBeGreaterThan(0);
    expect(ev.body.evidence[0].ref).toBe('E1');

    // Another session cannot see it
    expect(
      (
        await request(app)
          .get(`/api/v1/cases/${id}`)
          .set('X-Detecto-Session', 'other-session-token-bbbbbbbbbb')
      ).status,
    ).toBe(404);

    const run = await request(app)
      .post(`/api/v1/cases/${id}/assistant`)
      .set('X-Detecto-Session', SESSION);
    expect(run.body.assistant.inferences).toHaveLength(1);
    expect(app.ai.calls.find((x) => x.path === '/v1/investigate')).toBeTruthy();

    const patch = await request(app)
      .patch(`/api/v1/cases/${id}`)
      .set('X-Detecto-Session', SESSION)
      .send({ status: 'needs_review' });
    expect(patch.body.status).toBe('needs_review');
    const md = await request(app)
      .get(`/api/v1/cases/${id}/export`)
      .set('X-Detecto-Session', SESSION);
    expect(md.text).toContain('# Detecto case: Job offer from X');
    expect(md.text).toContain('Model inferences (not findings of fact)');

    // Evidence snapshot survives report expiry
    await app.store.reports.delete(reportId);
    expect(
      (await request(app).get(`/api/v1/cases/${id}`).set('X-Detecto-Session', SESSION)).body
        .evidence,
    ).toHaveLength(1);
  });
});

describe('admin (Detecto Command)', () => {
  it('enforces authentication and roles', async () => {
    const app = buildTestApp({ env: { ...ADMIN, ALLOW_REGISTRATION: 'true' } });
    await app.ctx.auth.bootstrapAdmin();
    expect((await request(app).get('/api/v1/admin/overview')).status).toBe(401);
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'u@detecto.test', password: 'user-password-1' });
    const user = await token(app, 'u@detecto.test', 'user-password-1');
    expect(
      (await request(app).get('/api/v1/admin/overview').set('Authorization', user)).status,
    ).toBe(403);
    const admin = await token(app, ADMIN.ADMIN_EMAIL, ADMIN.ADMIN_PASSWORD);
    const ov = await request(app).get('/api/v1/admin/overview').set('Authorization', admin);
    expect(ov.status).toBe(200);
    expect(ov.body.services.storeKind).toBe('memory');
    const bad = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: ADMIN.ADMIN_EMAIL, password: 'wrong' });
    expect(bad.status).toBe(401);
  });

  it('routes community reports through human review into the scam database', async () => {
    const app = buildTestApp({ env: ADMIN });
    await app.ctx.auth.bootstrapAdmin();
    const admin = await token(app, ADMIN.ADMIN_EMAIL, ADMIN.ADMIN_PASSWORD);
    const sub = await request(app)
      .post('/api/v1/community-reports')
      .send({ text: 'Pay fee to scam@ybl for job', category: 'recruitment.training_fee' });
    expect(sub.status).toBe(201);
    expect(await app.store.scamEntries.count()).toBe(0); // not before review
    const [pending] = (
      await request(app).get('/api/v1/admin/community-reports').set('Authorization', admin)
    ).body.items;
    const rev = await request(app)
      .post(`/api/v1/admin/community-reports/${pending.id}/review`)
      .set('Authorization', admin)
      .send({ decision: 'accepted' });
    expect(rev.body.scamEntryId).toBeTruthy();
    expect(await app.store.scamEntries.count()).toBe(1);
    // Only reviewed entries reach campaign clustering; a message can be matched to a campaign
    expect((await request(app).get('/api/v1/intel/campaigns')).status).toBe(200);
    const matched = await request(app)
      .post('/api/v1/intel/campaigns')
      .send({ text: 'Pay the fee to scam@ybl for the job' });
    expect(matched.status).toBe(200);
    const sent = app.ai.calls.filter((x) => x.path === '/v1/campaigns');
    expect(sent).toHaveLength(2);
    const body = sent[1]!.body as { text: string; entries: { text: string }[] };
    expect(body.text).toBe('Pay the fee to scam@ybl for the job');
    expect(body.entries).toHaveLength(1);
    const auditRes = await request(app).get('/api/v1/admin/audit').set('Authorization', admin);
    expect(auditRes.body.items.map((a: { action: string }) => a.action)).toContain(
      'community_report.review',
    );
  });

  it('requires a second reviewer for blacklist entries, which then feed analysis', async () => {
    const app = buildTestApp({ env: ADMIN });
    await app.ctx.auth.bootstrapAdmin();
    const admin = await token(app, ADMIN.ADMIN_EMAIL, ADMIN.ADMIN_PASSWORD);
    await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', admin)
      .send({ email: 'an@detecto.test', password: 'analyst-pass-1', role: 'analyst' });
    const analyst = await token(app, 'an@detecto.test', 'analyst-pass-1');
    const prop = await request(app)
      .post('/api/v1/admin/blacklist')
      .set('Authorization', analyst)
      .send({ type: 'domain', value: 'Bad-Shop.example', reason: 'confirmed fake shop' });
    expect(prop.status).toBe(201);
    const self = await request(app)
      .post(`/api/v1/admin/blacklist/${prop.body.id}/review`)
      .set('Authorization', analyst)
      .send({ decision: 'accepted' });
    expect(self.body.error.code).toBe('SELF_REVIEW');
    const ok = await request(app)
      .post(`/api/v1/admin/blacklist/${prop.body.id}/review`)
      .set('Authorization', admin)
      .send({ decision: 'accepted' });
    expect(ok.body.status).toBe('active');
    await makeReport(app);
    expect(app.ai.jobs.at(-1)!.blocklist).toEqual([
      expect.objectContaining({ type: 'domain', value: 'bad-shop.example' }),
    ]);
  });

  it('looks up a phone number on the reviewed blacklist, however it is written', async () => {
    const app = buildTestApp({ env: ADMIN });
    await app.ctx.auth.bootstrapAdmin();
    const admin = await token(app, ADMIN.ADMIN_EMAIL, ADMIN.ADMIN_PASSWORD);
    await request(app)
      .post('/api/v1/admin/users')
      .set('Authorization', admin)
      .send({ email: 'an@detecto.test', password: 'analyst-pass-1', role: 'analyst' });
    const analyst = await token(app, 'an@detecto.test', 'analyst-pass-1');
    const prop = await request(app)
      .post('/api/v1/admin/blacklist')
      .set('Authorization', analyst)
      .send({ type: 'phone', value: '+91 98765 43210', reason: 'fake bank KYC calls' });
    const before = await request(app).get('/api/v1/reputation?value=9876543210');
    expect(before.body.status).toBe('no_reports'); // a proposal is not yet evidence
    await request(app)
      .post(`/api/v1/admin/blacklist/${prop.body.id}/review`)
      .set('Authorization', admin)
      .send({ decision: 'accepted' });
    const after = await request(app).get('/api/v1/reputation?value=098765-43210');
    expect(after.body).toMatchObject({ type: 'phone', status: 'reported', scamReports: 0 });
    expect(after.body.blacklisted[0].reason).toBe('fake bank KYC calls');
    const bad = await request(app).get('/api/v1/reputation?value=hello there');
    expect(bad.status).toBe(422);
  });
});

describe('developer API (Detecto API)', () => {
  it('issues scoped keys, analyzes with wait=true and enforces scopes and limits', async () => {
    const app = buildTestApp({ env: { ALLOW_REGISTRATION: 'true', JWT_SECRET: 'y'.repeat(40) } });
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'dev@detecto.test', password: 'dev-password-1' });
    const jwt = await token(app, 'dev@detecto.test', 'dev-password-1');
    const created = await request(app)
      .post('/api/v1/developer/keys')
      .set('Authorization', jwt)
      .send({ name: 'ci', scopes: ['analyze', 'reports:read'] });
    expect(created.status).toBe(201);
    const key = created.body.key as string;
    expect(key).toMatch(/^dk_live_/);
    const stored = await app.store.apiKeys.get(created.body.id);
    expect(stored!.hash).not.toContain(key); // only a hash is stored

    expect((await request(app).post('/api/v1/analyze/text').send({ text: 'x' })).status).toBe(401);
    const res = await request(app)
      .post('/api/v1/analyze/text?wait=true')
      .set('X-API-Key', key)
      .send({ text: 'Share your OTP now' });
    expect(res.status).toBe(200);
    expect(res.body.report.riskScore).toBeGreaterThan(0);
    const rep = await request(app)
      .get(`/api/v1/api/reports/${res.body.report.id}`)
      .set('X-API-Key', key);
    expect(rep.status).toBe(200);
    expect((await request(app).get('/api/v1/api/history').set('X-API-Key', key)).status).toBe(403); // no history scope

    await app.store.apiKeys.update(created.body.id, { rateLimitPerMin: 1 });
    await request(app)
      .post('/api/v1/analyze/url')
      .set('X-API-Key', key)
      .send({ url: 'http://a.example' });
    const limited = await request(app)
      .post('/api/v1/analyze/url')
      .set('X-API-Key', key)
      .send({ url: 'http://a.example' });
    expect(limited.status).toBe(429);

    await request(app)
      .delete(`/api/v1/developer/keys/${created.body.id}`)
      .set('Authorization', jwt);
    expect(
      (await request(app).post('/api/v1/analyze/text').set('X-API-Key', key).send({ text: 'x' }))
        .status,
    ).toBe(401);
  });

  it('rejects internal webhook URLs', async () => {
    const app = buildTestApp({ env: { ALLOW_REGISTRATION: 'true' } });
    await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'w@detecto.test', password: 'dev-password-1' });
    const jwt = await token(app, 'w@detecto.test', 'dev-password-1');
    const k = await request(app)
      .post('/api/v1/developer/keys')
      .set('Authorization', jwt)
      .send({ name: 'w' });
    const res = await request(app)
      .post(`/api/v1/developer/keys/${k.body.id}/webhook`)
      .set('Authorization', jwt)
      .send({ url: 'http://169.254.169.254/' });
    expect(res.body.error.code).toBe('WEBHOOK_URL_REJECTED');
  });

  it('serves an OpenAPI document that embeds the shared Report schema', async () => {
    const res = await request(buildTestApp()).get('/api/v1/openapi.json');
    expect(res.body.openapi).toBe('3.1.0');
    expect(res.body.components.schemas.Report.properties.riskScore).toBeTruthy();
  });
});
