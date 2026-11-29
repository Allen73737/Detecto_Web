# Testing and measured performance

## Commands
| Package | Command |
|---|---|
| Frontend | `cd frontend && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build` |
| Gateway | `cd backend/gateway && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build` |
| AI service | `cd backend/ai-service && ruff check . && ruff format --check . && mypy app && python scripts/gen_contract.py --check && pytest` |
| Extension | `cd extension && node --test` |
| SDKs | `cd sdk/js && node --test` · `cd sdk/python && PYTHONPATH=. pytest tests` |
| Live smoke (real stack) | start AI service + gateway, then `node scripts/e2e-smoke.mjs` |
| Browser E2E | start AI service + gateway, then `cd frontend && npm run e2e` |
| Load test | start a gateway with `ANALYZE_RATE_LIMIT_MAX=1000` on :4001, then `node scripts/loadtest.mjs http://localhost:4001 50` |
| Engine benchmark | `cd backend/ai-service && python scripts/benchmark.py --n 30 --ocr` |

## Automated test results (last run)
| Suite | Result |
|---|---|
| AI service (pytest) | 61 passed — recognition, redaction, SSRF guard (20 blocked-URL cases, redirect + DNS-rebinding), rules incl. negation, fusion, pipeline on every sample type, zip bomb, archive members, blocklist floor, correlation, threat-feed matching, API job lifecycle, internal token, contract round-trip |
| Gateway (Vitest + Supertest) | 57 passed — lifecycle, PDF, feedback redaction, TTL expiry, uploads (magic bytes, size, sanitisation, deletion), zip bombs, CORS, rate limits incl. polling, cases, admin RBAC, community review, two-person blacklist, API keys/scopes/limits, webhook SSRF, OpenAPI, contract fixture, **MongoDB store against a real mongod** (mongodb-memory-server) |
| Frontend (Vitest + RTL) | 20 passed — scanner, file list, limits, progress stages, verdict/gauge/quantities, findings, evidence, highlighting, limitations, full report page, history, password estimator, status indicator |
| Extension (node:test) | 4 passed — minimal permissions, URL validation, payload selection, submit |
| SDKs | JS 4 passed, Python 4 passed |
| Contract | `gen_contract.py --check`: mirrors in sync |

The contract fixture used by gateway and frontend tests is a **real report produced by the Python
pipeline**, not a hand-written mock.

## Live smoke test against the real stack (`scripts/e2e-smoke.mjs`)
Real AI service (network lookups and OpenPhish feed on) + gateway (in-memory store).

| Input | Verdict | Risk | Time |
|---|---|---|---|
| Scam SMS (KYC + OTP + lookalike link) | critical | 94.2 | 5.7–9.0 s |
| Safe SMS | low | 0 | 0.7 s |
| `paypa1-secure-login.example` URL | moderate | 52 | 1.0–1.7 s |
| `https://example.com/` | low | 0–15 | 17–24 s (slow DNS on this network) |
| `http://169.254.169.254/...` | limited (raw-IP link); **not fetched**, SSRF limitation recorded | 28.7 | 0.8 s |
| Scam screenshot (OCR) | critical | 90.9 | 33–35 s |
| UPI QR code | limited, UPI request flagged | 36.1 | 12–15 s |
| Fake offer-letter PDF | critical, training-fee scam | 84.3 | 1.9–3.4 s |
| Phishing .eml | critical (DMARC fail, display-name spoof, link mismatch, Reply-To) | 97.1 | 20–38 s |
| Corrupt PNG | **inconclusive**, risk null | — | 1.0 s |
| PDF download | HTTP 200, valid `%PDF-` | | |
| `MZ` executable named `invoice.pdf` | rejected, 415 `UNSUPPORTED_FILE_TYPE` | | |

## Performance (hardware: Intel Core i3-1115G4, 2C/4T, 7.7 GB RAM, Windows 11, no GPU)
Engine benchmark (in-process, warm, network off, dev servers running at the same time):

| Input | Median | p95 | Target |
|---|---|---|---|
| Text, 214 chars | 217 ms | 683 ms | < 1.5 s ✅ |
| Text, 10,000 chars | 492 ms | 1,032 ms | < 1.5 s ✅ |
| PDF offer letter | 209 ms | 383 ms | < 4 s ✅ |
| Phishing .eml | 289 ms | 1,063 ms | < 4 s ✅ |
| Screenshot with OCR (RapidOCR) | 36 s | — | < 4 s ❌ |

Classifier alone: ≈ 6 ms/message.

**Concurrency** (`loadtest.mjs`, 50 simultaneous text scans through the gateway):
50/50 succeeded, 0 errors, wall clock 25.4 s, end-to-end p50 23.1 s, p95 24.3 s, ≈ 118 scans/min.

**Bottlenecks**:
1. OCR: RapidOCR takes 18–24 s per screenshot on this CPU (Tesseract in Docker is expected to be
   faster but has not been measured here). Disabling the angle classifier saved about 17%.
2. Live network checks: DNS through dnspython timed out on this network, so the OS-resolver
   fallback adds seconds; RDAP and TLS add round trips. They are cached for 6 h per domain.
3. Concurrency: one AI process with 4 scan threads on 2 cores, so scans queue. Scale by running more
   AI-service instances (the gateway is stateless apart from rate-limit counters).

## Not run here
Playwright browser E2E: written (`frontend/e2e/flows.spec.ts`: paste text, upload image, upload
PDF, blocked URL, unreadable file), but every browser timed out at launch in this environment. The
same flows were checked against the real stack with the smoke script above.
