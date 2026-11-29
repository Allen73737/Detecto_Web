#!/usr/bin/env node
// Live end-to-end smoke test against a running stack (gateway + AI service).
//   node scripts/e2e-smoke.mjs [gatewayUrl]
// Exercises the Phase 1 acceptance inputs with REAL services (no mocks).
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const BASE = process.argv[2] ?? 'http://localhost:4000';
const SAMPLES = join(import.meta.dirname, '..', 'docs', 'samples');
const session = 'e2e-smoke-session-' + Math.random().toString(36).slice(2, 12);

async function analyze(body) {
  const init = body instanceof FormData
    ? { method: 'POST', body, headers: { 'X-Detecto-Session': session } }
    : { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'X-Detecto-Session': session } };
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/v1/analyze`, init);
  if (res.status !== 202) throw new Error(`analyze ${res.status}: ${await res.text()}`);
  const { scanId } = await res.json();
  const stages = new Set();
  for (;;) {
    const scan = await (await fetch(`${BASE}/api/v1/scans/${scanId}`)).json();
    stages.add(scan.stage);
    if (scan.status === 'failed') throw new Error(`scan failed: ${scan.error}`);
    if (scan.status === 'done') {
      const report = await (await fetch(`${BASE}/api/v1/reports/${scan.reportId}`)).json();
      return { report, ms: Date.now() - t0, stages: [...stages] };
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

async function file(name, type) {
  const form = new FormData();
  form.append('files', new Blob([await readFile(join(SAMPLES, name))], { type }), name);
  return form;
}

const cases = [
  ['scam SMS (text)', () => readFile(join(SAMPLES, 'scam_sms.txt'), 'utf8').then((text) => ({ text }))],
  ['safe SMS (text)', () => readFile(join(SAMPLES, 'safe_sms.txt'), 'utf8').then((text) => ({ text }))],
  ['suspicious URL', async () => ({ text: 'http://paypa1-secure-login.example/verify' })],
  ['real URL (example.com)', async () => ({ text: 'https://example.com/' })],
  ['SSRF: metadata URL', async () => ({ text: 'http://169.254.169.254/latest/meta-data/' })],
  ['scam screenshot', () => file('scam_screenshot.png', 'image/png')],
  ['UPI QR code', () => file('upi_payment_qr.png', 'image/png')],
  ['fake offer letter PDF', () => file('fake_offer_letter.pdf', 'application/pdf')],
  ['phishing email', () => file('phishing_email.eml', 'message/rfc822')],
  ['unreadable image', () => file('corrupt_image.png', 'image/png')],
];

let failures = 0;
for (const [name, make] of cases) {
  try {
    const { report: r, ms, stages } = await analyze(await make());
    console.log(`\n== ${name}: ${r.verdict} | risk ${r.riskScore ?? 'n/a'} | ${r.category.primary} | ext ${r.externalEvidenceStrength} | ${ms} ms`);
    console.log(`   stages seen: ${stages.join(' > ')}`);
    console.log(`   inputs: ${r.inputs.map((i) => `${i.kind}:${i.status}[${i.detectedModalities}]`).join(', ')}`);
    console.log(`   findings: ${r.findings.slice(0, 5).map((f) => f.title).join(' | ') || '-'}`);
    console.log(`   transmissions: ${r.externalTransmissions.map((t) => t.service).join(', ') || 'none'}`);
    if (r.limitations.length) console.log(`   limitations: ${r.limitations.slice(0, 3).map((l) => l.slice(0, 90)).join(' | ')}`);
    if (r.fraudProbability !== null) throw new Error('fraudProbability must be null');
  } catch (e) {
    failures++;
    console.log(`\n!! ${name}: ${e.message}`);
  }
}

// PDF report download for the last scan of the session
const hist = await (await fetch(`${BASE}/api/v1/history`, { headers: { 'X-Detecto-Session': session } })).json();
const pdf = await fetch(`${BASE}/api/v1/reports/${hist.items[0].reportId}/pdf`);
const bytes = Buffer.from(await pdf.arrayBuffer());
console.log(`\n== PDF download: HTTP ${pdf.status}, ${bytes.length} bytes, header ${bytes.subarray(0, 5)}`);
// Upload rejected by magic bytes
const exe = new FormData();
exe.append('files', new Blob([Buffer.concat([Buffer.from('MZ'), Buffer.alloc(100)])]), 'invoice.pdf');
const rej = await fetch(`${BASE}/api/v1/analyze`, { method: 'POST', body: exe });
console.log(`== executable disguised as PDF: HTTP ${rej.status} ${(await rej.json()).error.code}`);
process.exit(failures ? 1 : 0);
