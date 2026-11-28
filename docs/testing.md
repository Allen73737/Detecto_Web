# Testing

## Commands
| Package | Command |
| --- | --- |
| Frontend | `cd frontend && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build` |
| Gateway | `cd backend/gateway && npm run lint && npm run format:check && npm run typecheck && npm test && npm run build` |
| AI service | `cd backend/ai-service && ruff check . && ruff format --check . && mypy app && pytest` |

CI runs exactly these commands (`.github/workflows/ci.yml`).

## Current coverage (Phase 0)
- **AI service (pytest):** health response, request-ID propagation, standard 404 error shape.
- **Gateway (Vitest + Supertest):** health ok/degraded, security headers, request ID, CORS allow/deny, the real-HTTP AI client against a local stub server (up and unreachable), 404 shape, malformed JSON without a stack trace, rate limiting, config validation that does not echo values.
- **Frontend (Vitest + RTL):** home headline, "In development" labelling, not-found route, and the status indicator in its ok/degraded/offline states (fetch mocked at the network boundary).

## Planned
Contract tests across all three packages (Phase 1), scan-lifecycle integration tests, security tests (SSRF, malformed and oversized uploads, archive bombs), and Playwright end-to-end flows (paste text, upload image, upload PDF, blocked URL, unreadable file).
