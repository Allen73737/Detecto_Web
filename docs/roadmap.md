# Roadmap

Honest status of every feature. "Completed" means built, tested and run. Last updated: 2026-11-29.

## Completed
**Phase 0: Foundation**
- Repository layout, CLAUDE.md, README, docs skeleton, `.gitignore`, `.env.example` per service.
- AI service (FastAPI): `GET /health`, request-ID propagation, standard error shape, JSON logging. 3 pytest tests.
- Gateway (Express + TS): `GET /health` with live AI-service and MongoDB dependency checks, request IDs, Helmet, strict CORS allow-list, fair-use rate limit on `/api`, standard error shape, content-free Pino logs. Vitest + Supertest tests.
- Frontend (React + Vite + TS): Tailwind + shadcn/ui setup, React Router routes, dark emerald theme, live status indicator driven by the real gateway `/health`. Vitest + RTL tests.
- Lint/format/typecheck/test tooling in all three packages; GitHub Actions CI workflow.

**Not verified in Phase 0:**
- `docker compose up` (Docker was not installed on the development machine). The Dockerfiles and compose file are written but have not been built.
- CI on GitHub (there is no remote yet). The same commands pass locally.

## In development
- None. Phase 1 starts after approval.

## Planned
- **Phase 1: Core platform (MVP):** scanner UI, content recognition, text scam model + rules, OCR, URL analysis with SSRF guard, lite threat intel, fusion engine, report page, PDF report, history, TTL deletion, PII redaction, contract drift check.
- **Phase 2: Advanced detection:** QR, email (EML), documents (PDF/DOCX, YARA), image scam cues, richer domain intel, multi-file correlation.
- **Phase 3: AI investigation assistant:** case workspace, tool-orchestrating agent.
- **Phase 4: Digital safety suite.**
- **Phase 5: Detecto Intelligence:** threat explorer, similarity search, fraud graph.
- **Phase 6: Detecto Command (admin):** auth, RBAC, audit logs.
- **Phase 7: Detecto Guard browser extension.**
- **Phase 8: Detecto API:** keys, SDKs, OpenAPI docs.
- **Phase 9: Optimization and production readiness.**

## Out of scope (will not be built)
Deepfake detection, voice-scam detection, language detection, phishing simulator, security quiz.
