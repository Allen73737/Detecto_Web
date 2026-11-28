# Security

## Implemented (Phase 0)
| Control | Where | Notes |
| --- | --- | --- |
| Security headers | Gateway (`helmet`), frontend nginx | `x-powered-by` disabled |
| Strict CORS allow-list | Gateway `CORS_ORIGINS` | Unknown origins get no `Access-Control-Allow-Origin` (tested) |
| Fair-use rate limit | Gateway `/api/*` | Default 60 requests/min per IP, in-memory store; `/health` exempt (tested) |
| Request IDs | Both services | Incoming IDs validated (charset, length ≤ 128) |
| Standard errors, no stack traces | Both services | Tested |
| JSON body limit | Gateway | 100 kB |
| Content-free logs | Gateway (Pino serializers log method, path without query, status); AI service JSON logger | Auth/cookie headers redacted |
| Config validation | Gateway (Zod) | Errors name variables, never echo values (tested) |
| Secrets handling | `.env` gitignored; only `.env.example` committed; frontend env is public-only (`VITE_API_BASE_URL`) | |
| Internal-only AI service | docker-compose publishes no AI-service port | |
| Non-root containers | All Dockerfiles | |
| Dependency audit | CI `audit` job (`npm audit`, `pip-audit`) | Reported, non-blocking |

## Planned
- **Phase 1:** magic-byte upload allow-list, size/archive-bomb limits, isolated parsing with timeouts, SSRF guard (private/loopback/link-local/metadata ranges, re-validation after every redirect against DNS rebinding), PII redaction, TTL deletion, and a shared internal token between the gateway and the AI service.
- **Phase 6:** JWT + Argon2/bcrypt auth, RBAC, admin audit logs.
- The in-memory rate limiter does not share state across instances. This will be revisited if more than one gateway instance is ever deployed.

## Threat model (initial)
| Threat | Mitigation |
| --- | --- |
| Direct calls to the AI service | Not exposed publicly; internal token planned for Phase 1 |
| Abuse/DoS of the free service | Rate limiting, body limits, async scans (Phase 1) |
| Leaking submitted content via logs | Logs record request metadata only |
| Secret leakage to the browser | Only `VITE_API_BASE_URL` is bundled |
| SSRF via URL analysis | SSRF guard (Phase 1, with tests) |
| Malicious uploads | Never executed; magic-byte validation and sandboxed parsing (Phase 1) |
