import { readdirSync } from 'node:fs';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, fakeAi, fakeZip, PNG, SESSION, waitForScan } from './helpers.js';

describe('scan lifecycle', () => {
  it('accepts text, runs asynchronously and returns a full report', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', SESSION)
      .send({ text: 'Your account will be blocked, share OTP' });
    expect(res.status).toBe(202);
    const scan = await waitForScan(app, res.body.scanId);
    expect(scan.status).toBe('done');
    const rep = await request(app).get(`/api/v1/reports/${scan.reportId}`);
    expect(rep.status).toBe(200);
    expect(rep.body.fraudProbability).toBeNull();
    expect(rep.body.verdict).toBe('critical');
    expect(app.ai.jobs[0]!.text).toContain('OTP');
    expect(app.ai.jobs[0]!.retentionHours).toBe(24);

    const pdf = await request(app).get(`/api/v1/reports/${scan.reportId}/pdf`).buffer(true);
    expect(pdf.status).toBe(200);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

    const hist = await request(app).get('/api/v1/history').set('X-Detecto-Session', SESSION);
    expect(hist.body.items).toHaveLength(1);

    const fb = await request(app).post('/api/v1/feedback').send({
      reportId: scan.reportId,
      rating: 'incorrect',
      comment: 'mail me at someone@gmail.com',
    });
    expect(fb.status).toBe(201);
    const [stored] = await app.store.feedback.find();
    expect(stored!.status).toBe('pending_review');
    expect(stored!.comment).not.toContain('someone@');

    // Only the creating session may delete
    expect((await request(app).delete(`/api/v1/reports/${scan.reportId}`)).status).toBe(403);
    const del = await request(app)
      .delete(`/api/v1/reports/${scan.reportId}`)
      .set('X-Detecto-Session', SESSION);
    expect(del.status).toBe(204);
    expect((await request(app).get(`/api/v1/reports/${scan.reportId}`)).status).toBe(404);
  });

  it('marks scans failed with a safe message when analysis fails', async () => {
    const app = buildTestApp({ ai: fakeAi({ fail: true }) });
    const res = await request(app).post('/api/v1/analyze').send({ text: 'hello there' });
    const scan = await waitForScan(app, res.body.scanId);
    expect(scan.status).toBe('failed');
    expect(scan.error).toMatch(/could not be completed/);
  });

  it('passes live step notes through while a scan runs, and clears them when done', async () => {
    const ai = fakeAi();
    const finish = ai.getJob;
    let polls = 0;
    ai.getJob = async (jobId) =>
      ++polls <= 4
        ? {
            jobId,
            status: 'extracting',
            stage: 'extracting',
            progress: 0.25,
            detail: 'Reading page 2 of 3 with OCR',
            report: null,
          }
        : finish(jobId);
    const app = buildTestApp({ ai });
    const res = await request(app)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', SESSION)
      .send({ text: 'scan me' });
    let seen: string | null = null;
    for (let i = 0; i < 40 && !seen; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const s = await request(app).get(`/api/v1/scans/${res.body.scanId}`);
      seen = s.body.detail ?? null;
    }
    expect(seen).toBe('Reading page 2 of 3 with OCR');
    const done = await waitForScan(app, res.body.scanId);
    expect(done.status).toBe('done');
    expect(done.detail).toBeNull();
  });

  it('survives transient status-poll failures', async () => {
    const app = buildTestApp({ ai: fakeAi({ flaky: 2 }) });
    const res = await request(app).post('/api/v1/analyze').send({ text: 'hello there' });
    const scan = await waitForScan(app, res.body.scanId);
    expect(scan.status).toBe('done');
  });

  it('validates input', async () => {
    const app = buildTestApp();
    expect((await request(app).post('/api/v1/analyze').send({})).body.error.code).toBe(
      'NOTHING_TO_ANALYZE',
    );
    const long = await request(app)
      .post('/api/v1/analyze')
      .send({ text: 'a'.repeat(10_001) });
    expect(long.status).toBe(413);
    expect((await request(app).get('/api/v1/scans/nope')).status).toBe(404);
  });

  it('expires reports via TTL', async () => {
    const app = buildTestApp();
    const res = await request(app).post('/api/v1/analyze').send({ text: 'some message text' });
    const scan = await waitForScan(app, res.body.scanId);
    const doc = await app.store.reports.get(scan.reportId);
    await app.store.reports.update(doc!.id, {
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    expect((await request(app).get(`/api/v1/reports/${scan.reportId}`)).status).toBe(404);
  });
});

describe('uploads', () => {
  it('accepts a valid image and deletes the upload after processing', async () => {
    const app = buildTestApp();
    const res = await request(app).post('/api/v1/analyze').attach('files', PNG, 'shot.png');
    expect(res.status).toBe(202);
    await waitForScan(app, res.body.scanId);
    await app.ctx.orch.idle();
    expect(app.ai.jobs[0]!.files[0]!.name).toBe('shot.png');
    expect(readdirSync(app.uploadDir)).toHaveLength(0);
  });

  it('judges by magic bytes, not extension, and cleans up rejected files', async () => {
    const app = buildTestApp();
    const exe = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(200, 0)]);
    const res = await request(app).post('/api/v1/analyze').attach('files', exe, 'photo.png');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');
    expect(readdirSync(app.uploadDir)).toHaveLength(0);
  });

  it('sanitises filenames', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/v1/analyze')
      .attach('files', PNG, '../../etc/pa ss<wd>.png');
    expect(res.status).toBe(202);
    await waitForScan(app, res.body.scanId);
    expect(app.ai.jobs[0]!.files[0]!.name).toBe('pa ss_wd_.png');
  });

  it('enforces the per-file size limit', async () => {
    const app = buildTestApp({ env: { MAX_FILE_MB: '0.001' } });
    const big = Buffer.concat([PNG, Buffer.alloc(5000)]);
    const res = await request(app).post('/api/v1/analyze').attach('files', big, 'big.png');
    expect(res.status).toBe(413);
    expect(readdirSync(app.uploadDir)).toHaveLength(0);
  });

  it('rejects zip bombs before accepting them', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/v1/analyze')
      .attach('files', fakeZip(10, 50_000_000), 'b.zip');
    expect(res.status).toBe(415);
    expect(res.body.error.code).toBe('ARCHIVE_REJECTED');
  });
});

describe('wired workbench endpoints', () => {
  it('exports reports as downloadable JSON and plain-text summary', async () => {
    const app = buildTestApp();
    const res = await request(app)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', SESSION)
      .send({ text: 'Pay Rs 1999 to scam@ybl' });
    const scan = await waitForScan(app, res.body.scanId);

    const jsonRes = await request(app).get(`/api/v1/reports/${scan.reportId}/export?format=json`);
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers['content-type']).toContain('application/json');
    expect(jsonRes.headers['content-disposition']).toContain('.json"');
    expect(jsonRes.headers['cache-control']).toBe('private, no-store');
    expect(JSON.parse(jsonRes.text).verdict).toBe('critical');

    const txtRes = await request(app).get(`/api/v1/reports/${scan.reportId}/export?format=txt`);
    expect(txtRes.status).toBe(200);
    expect(txtRes.headers['content-type']).toContain('text/plain');
    expect(txtRes.headers['content-disposition']).toContain('.txt"');
    expect(txtRes.text).toContain('Detecto Analysis Report');
    expect(txtRes.text).toContain('heuristic, not a probability');

    const bad = await request(app).get(`/api/v1/reports/${scan.reportId}/export?format=xml`);
    expect(bad.status).toBe(422);
  });

  it('clears only the caller session history on DELETE /api/v1/history', async () => {
    const app = buildTestApp();
    const other = 'other-session-token-bbbbbbbbbb';
    const r1 = await request(app)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', SESSION)
      .send({ text: 'first message' });
    const r2 = await request(app)
      .post('/api/v1/analyze')
      .set('X-Detecto-Session', other)
      .send({ text: 'second message' });
    const s1 = await waitForScan(app, r1.body.scanId);
    const s2 = await waitForScan(app, r2.body.scanId);

    expect((await request(app).delete('/api/v1/history')).status).toBe(400);
    const cleared = await request(app).delete('/api/v1/history').set('X-Detecto-Session', SESSION);
    expect(cleared.status).toBe(200);
    expect(cleared.body.deleted).toBe(1);
    expect((await request(app).get(`/api/v1/reports/${s1.reportId}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/reports/${s2.reportId}`)).status).toBe(200);
  });

  it('proxies redacted entity extraction via POST /api/v1/intel/entities', async () => {
    const app = buildTestApp();
    const empty = await request(app).post('/api/v1/intel/entities').send({ text: '   ' });
    expect(empty.status).toBe(422);

    const ok = await request(app)
      .post('/api/v1/intel/entities')
      .send({ text: 'Pay Rs 500 to scam@ybl' });
    expect(ok.status).toBe(200);
    expect(ok.body.entities).toEqual([{ type: 'upi', value: 'scam@ybl' }]);
    expect(app.ai.calls.find((c) => c.path === '/v1/entities')).toBeTruthy();
  });
});
