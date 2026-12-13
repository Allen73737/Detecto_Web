# Security

## Controls (implemented and tested unless noted)
| Area | Control | Where |
|---|---|---|
| Uploads | Magic-byte allow-list (extension ignored), per-file 15 MB, 10 files, 40 MB/request, random on-disk names, filename sanitisation, rejected files deleted | `gateway/src/middleware/uploadValidation.ts` |
| Archives | ZIP central directory inspected before acceptance (entries ≤ 500, ≤ 50 MB expanded, ratio ≤ 100:1, no nested archives); AI side re-checks while extracting, depth 1 | `gateway/src/lib/zipInspect.ts`, `ai-service/app/modules/extractors.py` |
| Parsing | Separate worker process, 45 s timeout (pool killed and recreated), 1.5 GB address-space limit on Linux, Pillow pixel cap, PDF page cap; nothing executed (macros/JS flagged only) | `ai-service/app/security/safe_parse.py` |
| SSRF | Scheme/port allow-list, no credentials, blocks private, loopback, link-local, CGNAT, reserved, metadata, IPv4-mapped, NAT64 and numeric-encoded IPs; every redirect re-validated; connection pinned to the validated IP (DNS rebinding); size/time/redirect caps; no cookies, no JS | `ai-service/app/security/{ssrf_guard,safe_fetch}.py` |
| Webhooks | Same guard in Node: validating DNS lookup used for the actual connection, no redirects, 5 s timeout, HMAC-SHA256 signature | `gateway/src/lib/ssrfGuard.ts` |
| Internal API | AI service requires `X-Internal-Token` (constant-time compare); no published port in compose | `ai-service/app/api/v1.py` |
| HTTP | Helmet, strict CORS allow-list, request IDs, standard error shape without stack traces, 200 kB JSON limit | gateway |
| Abuse | Per-IP fair use (120 req/min), scans 15/min, status polls 600/min, login 20/15 min, per-key API limits | `gateway/src/middleware/rateLimit.ts` |
| Auth | bcrypt (12 rounds), HS256 JWT (8 h), RBAC user < analyst < admin, self-lockout protection, two-person blacklist review | `gateway/src/services/auth.ts`, `routes/admin.ts` |
| API keys | Shown once, SHA-256 hash stored, scopes, revocation | gateway |
| Audit | Admin/analyst actions logged (1-year TTL) | `gateway/src/services/audit.ts` |
| Logging | Method, path without query, status, timing, request ID only; auth headers redacted; never content | both services |
| Secrets | `.env` gitignored; frontend bundles only `VITE_API_BASE_URL`; production refuses to start without `INTERNAL_TOKEN`, `JWT_SECRET`, `MONGODB_URI` | `gateway/src/config/env.ts` |
| Model artifacts | joblib pickles loaded only if SHA-256 matches training metadata | `ai-service/app/modules/text_model.py` |
| Dependencies | `npm audit` and `pip-audit` in CI (non-blocking) | `.github/workflows/ci.yml` |

## Threat model
| Threat | Mitigation |
|---|---|
| Malicious upload exploits a parser | Isolated worker with limits; magic-byte allow-list; nothing executed |
| Zip/decompression bomb | Central-directory checks before acceptance plus streamed size caps |
| SSRF through submitted links, redirects or webhooks | Guards above, with tests for metadata IPs, rebinding and encoded IPs |
| Direct calls to the AI service | Internal token, not publicly exposed |
| DoS of a free deployment | Rate limits, async scans, timeouts |
| Data leakage via logs | Content-free logging |
| Poisoning of the scam DB / training data | Human review of community reports and feedback; two-person blacklist |
| LLM inventing accusations | LLM off by default; may only rephrase; output validated; template fallback |
| JWT theft (XSS) | Token in sessionStorage for staff pages only; React escaping; no `dangerouslySetInnerHTML` |

## Known limitations
- Rate-limit counters are in memory per instance (use Redis for multiple instances).
- The 1.5 GB memory limit for parsers applies only on Linux (Windows has no `RLIMIT_AS`).
- JWTs cannot be revoked before expiry (disabling a user blocks new requests, because the user is
  re-checked on each request).
- ClamAV is optional (it needs about 1.5 GB of RAM). When it is not connected, every report says
  that files were not scanned for viruses; a failed scan is never treated as clean.
