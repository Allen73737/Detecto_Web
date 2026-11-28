# Architecture

## Components

| Component | Path | Runtime | Exposure |
| --- | --- | --- | --- |
| Frontend (Detecto Web) | `frontend/` | Static SPA (React + Vite) | Public |
| Gateway | `backend/gateway/` | Node 20 + Express | Public API |
| AI service (Detecto AI) | `backend/ai-service/` | Python 3.11 + FastAPI | Internal only |
| Database | MongoDB 7 / Atlas free tier | — | Internal only |

## Boundaries
- `frontend/` and `backend/` never import from each other; they communicate only over HTTP.
- The browser talks **only** to the gateway (`frontend/src/lib/api.ts` is the single call site).
- Only the gateway talks to the AI service. In docker-compose the AI service publishes no host port.
- Each service has its own dependency file, Dockerfile, `.env.example`, README and tests, and starts on its own.

## Request flow (Phase 0)
```
Browser ─GET /health─▶ Gateway ─GET /health (X-Request-Id)─▶ AI service
                          └─ mongoose readyState (if MONGODB_URI set)
```
The gateway reports `ok` when every configured dependency is up, and `degraded` when one is down. An unconfigured database is reported as `disabled` and does not degrade.

## Planned scan lifecycle (Phase 1)
`POST /api/v1/analyze` returns `202 { scanId }`. The client then polls `GET /api/v1/scans/:id` through these stages: queued → recognizing → extracting → analyzing → fusing → reporting → done/failed. Then `GET /api/v1/reports/:id`. The design is asynchronous so free-tier request timeouts never break the UI.

## Shared contract
Pydantic models in `backend/ai-service/app/schemas/` are the source of truth. They are mirrored in `backend/gateway/src/types/api.ts` and `frontend/src/lib/types.ts`. Phase 1 adds a JSON-Schema export and a drift-check script that runs in CI.
