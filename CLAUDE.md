# Detecto — Standing Rules

Detecto is an AI-powered multi-modal fraud and scam detection system. Tagline: "Check Before You Trust."

## Rules (follow every session)
1. Read this file and `docs/roadmap.md` at the start of every session.
2. One phase at a time. Plan first, list files, then build. Ask approval before large or risky changes. After each phase: run tests and the app, update `docs/roadmap.md`, commit, report, then STOP and wait for "continue".
3. Small working commits with clear messages. Never leave main broken.
4. Write tests with the code and run them before saying anything is done.
5. Never claim a feature works until you ran it. State plainly what is stubbed, mocked, or unverified.
6. Keep `frontend/` and `backend/` strictly separated; HTTP only between them. The browser talks only to the gateway; only the gateway talks to the AI service.
7. The frontend is React + Vite (NOT Next.js). Do not introduce Next.js or server-side rendering.
8. Prefer free, open-source, local options. Ask before adding any dependency that costs money or requires an account.
9. Never implement deepfake, voice-scam, language-detection, phishing-simulator, or quiz features.
10. Keep the four quantities (model confidence, fraud probability, risk score, external evidence strength) separate everywhere. A risk score is not a calibrated probability; `fraudProbability` is null unless a calibrated model supports it.

## Hard constraints (summary)
- Fully free to build and run; optional free-tier providers only behind feature flags.
- Never fake functionality. Demo data is labelled "Demo data"; unbuilt features are labelled "Planned" / "In development".
- Never claim safety without evidence: unsupported/unreadable/failed => "could not analyze" or "inconclusive", never "safe".
- Domain age alone is not proof of fraud; missing SPF/DKIM/DMARC is not a failure.
- LLMs only rephrase established findings, with a deterministic template fallback.
- Secrets never reach the frontend or logs. Submitted content never appears in logs.
- Never execute uploaded content. Parse in isolation with size/time/memory limits.
- Community feedback requires human review before entering training data or the scam DB.

## Layout and ports
- `frontend/` — React 18 + Vite + TS SPA, port 5173 (dev)
- `backend/gateway/` — Node + Express + TS, port 4000
- `backend/ai-service/` — Python + FastAPI, port 8000
- MongoDB — port 27017 (docker-compose)

## Contract source of truth
Pydantic models in `backend/ai-service/app/schemas/` are the source of truth. TypeScript mirrors live in `frontend/src/lib/types.ts` and `backend/gateway/src/types/`. A drift-check script will be added in Phase 1 when the report schema exists.

## Verification commands
- Frontend: `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`
- Gateway: `npm run lint && npm run format:check && npm run typecheck && npm test && npm run build`
- AI service: `ruff check . && ruff format --check . && mypy app && pytest`
