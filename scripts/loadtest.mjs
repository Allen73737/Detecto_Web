#!/usr/bin/env node
// Concurrency test: N simultaneous text scans through the gateway (real AI service).
//   node scripts/loadtest.mjs [gatewayUrl] [concurrency]
// Run against a gateway started with a raised ANALYZE_RATE_LIMIT_MAX (the default fair-use
// limit would, correctly, reject 50 scans/minute from one IP).
const BASE = process.argv[2] ?? 'http://localhost:4001';
const N = Number(process.argv[3] ?? 50);
const TEXTS = [
  'Dear customer your account will be blocked today, update KYC at http://kyc-verify.example and share OTP',
  'Congratulations! You won Rs 25,00,000 in the KBC lucky draw. Pay processing fee of Rs 4999 to claim.',
  'Hi, are we still meeting at 6 for the project review? I will bring the slides.',
  'Part time job: like YouTube videos and earn Rs 3000 daily. Contact HR on WhatsApp +91 9876543210',
  'Your parcel is on hold due to incomplete address. Pay Rs 25 redelivery fee at http://parcel-fix.example',
];

async function one(i) {
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/v1/analyze`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ text: `${TEXTS[i % TEXTS.length]} (#${i})` }),
  });
  if (res.status !== 202) return { ok: false, ms: Date.now() - t0, status: res.status };
  const { scanId } = await res.json();
  for (;;) {
    await new Promise((r) => setTimeout(r, 400));
    const s = await (await fetch(`${BASE}/api/v1/scans/${scanId}`)).json();
    if (s.status === 'done') return { ok: true, ms: Date.now() - t0 };
    if (s.status === 'failed') return { ok: false, ms: Date.now() - t0, status: 'failed' };
  }
}

const t0 = Date.now();
const results = await Promise.all(Array.from({ length: N }, (_, i) => one(i)));
const wall = Date.now() - t0;
const ok = results.filter((r) => r.ok).map((r) => r.ms).sort((a, b) => a - b);
const pct = (p) => ok[Math.min(ok.length - 1, Math.floor((p / 100) * ok.length))];
console.log(JSON.stringify({
  concurrency: N,
  succeeded: ok.length,
  failed: results.filter((r) => !r.ok).map((r) => r.status),
  wallClockMs: wall,
  endToEndMs: { p50: pct(50), p95: pct(95), max: ok.at(-1) },
  throughputPerMin: Math.round((ok.length / wall) * 60_000),
}, null, 2));
