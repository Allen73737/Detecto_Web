import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, SESSION, waitForScan } from './helpers.js';

async function caseWithEvidence(app: ReturnType<typeof buildTestApp>) {
  const scan = await request(app)
    .post('/api/v1/analyze')
    .set('X-Detecto-Session', SESSION)
    .send({ text: 'Your SBI KYC expires today, share OTP' });
  const { reportId } = await waitForScan(app, scan.body.scanId);
  const c = await request(app)
    .post('/api/v1/cases')
    .set('X-Detecto-Session', SESSION)
    .send({ title: 'KYC call' });
  await request(app)
    .post(`/api/v1/cases/${c.body.id}/evidence`)
    .set('X-Detecto-Session', SESSION)
    .send({ reportId });
  return c.body.id as string;
}

describe('cybercrime.gov.in complaint pack', () => {
  it('drafts a complaint with a suggested category, suspects and fields to fill', async () => {
    const app = buildTestApp();
    const id = await caseWithEvidence(app);
    const res = await request(app)
      .get(`/api/v1/cases/${id}/complaint`)
      .set('X-Detecto-Session', SESSION);
    expect(res.status).toBe(200);
    expect(res.body.portal).toBe('https://cybercrime.gov.in');
    expect(res.body.helpline).toBe('1930');
    expect(res.body.suggestedCategory).toMatchObject({
      category: 'Online Financial Fraud',
      subCategory: 'Internet banking related fraud',
    });
    const amount = res.body.fields.find((f: { label: string }) => f.label.startsWith('Amount'));
    expect(amount).toMatchObject({ value: '[fill in]', needsInput: true });
    expect(res.body.suspects.some((s: { type: string }) => s.type === 'phone')).toBe(true);
    // Masked identifiers are flagged, with an instruction to copy the full value.
    expect(res.body.suspects.find((s: { type: string }) => s.type === 'phone').masked).toBe(true);
    expect(res.body.notes.join(' ')).toMatch(/partly masked/);
    expect(res.body.evidence[0].ref).toBe('E1');
    expect(res.body.text).toContain('does not determine whether any person committed fraud');
  });

  it('downloads as text and refuses empty or foreign cases', async () => {
    const app = buildTestApp();
    const id = await caseWithEvidence(app);
    const txt = await request(app)
      .get(`/api/v1/cases/${id}/complaint?format=txt`)
      .set('X-Detecto-Session', SESSION);
    expect(txt.headers['content-type']).toMatch(/text\/plain/);
    expect(txt.headers['content-disposition']).toMatch(/cybercrime-complaint-/);
    expect(txt.text).toMatch(/^COMPLAINT DRAFT/);

    const other = await request(app)
      .get(`/api/v1/cases/${id}/complaint`)
      .set('X-Detecto-Session', 'other-session-token-bbbbbbbbbb');
    expect(other.status).toBe(404);

    const empty = await request(app)
      .post('/api/v1/cases')
      .set('X-Detecto-Session', SESSION)
      .send({ title: 'Nothing yet' });
    const none = await request(app)
      .get(`/api/v1/cases/${empty.body.id}/complaint`)
      .set('X-Detecto-Session', SESSION);
    expect(none.status).toBe(409);
  });
});
