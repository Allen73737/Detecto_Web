# Architecture

```
Browser (React SPA) ──HTTPS──▶ Gateway (Express, :4000) ──HTTP + X-Internal-Token──▶ AI service (FastAPI, :8000)
Browser extension ─────────────▲      │                                                 │
SDKs / API clients ────────────┘      ├─▶ MongoDB (TTL indexes) / in-memory dev store     ├─▶ parse worker processes (isolated)
                                      └─▶ webhooks (SSRF-guarded)                         └─▶ DNS · rdap.org · target site · feeds (SSRF-guarded)
```

## Components
| Component | Path | Responsibility |
|---|---|---|
| Detecto Web | `frontend/` | Scanner, reports, history, investigations, safety suite, intelligence, developer portal, admin console |
| Gateway | `backend/gateway/` | Public API, validation, uploads, rate limits, auth/RBAC, storage with TTL, PDF, cases, API keys, webhooks, audit |
| Detecto AI | `backend/ai-service/` | Recognition, extraction, detection modules, fusion, explanations, investigation agent, similarity, fraud graph |
| Detecto Guard | `extension/` | MV3 extension → public analyze endpoint |
| SDKs | `sdk/python`, `sdk/js` | API clients |

Boundaries: `frontend/` and `backend/` share no code; the frontend only calls the gateway
(`frontend/src/lib/api.ts`); only the gateway calls the AI service.

## Scan lifecycle
1. `POST /api/v1/analyze`: the gateway validates uploads (magic bytes, limits, ZIP inspection), stores
   them under random names, creates a scan (24 h TTL) and returns 202.
2. The orchestrator submits a job (`POST /v1/jobs`) with the active human-reviewed blacklist, then polls
   it, mirroring real stages into the scan record (tolerating transient poll errors).
3. AI pipeline (`app/pipeline.py`):
   - **recognizing**: magic-byte sniffing, kinds, modalities, limits;
   - **extracting**: isolated worker extracts OCR text/QR (images), text/links/markers/YARA (PDF),
     text/links/macros (DOCX), headers/body/links/attachments (EML), members (ZIP, depth 1);
   - **analyzing**: entity extraction → PII redaction → rules + classifier on redacted text →
     type-specific analyzers → QR payloads → URL analysis in parallel (SSRF-guarded) → correlation;
   - **fusing**: noisy-OR with floors (see `scoring-and-fusion.md`);
   - **reporting**: template summary (optional validated LLM rephrase), actions, contract-validated report.
4. The gateway stores the report (TTL), updates daily aggregates (no content), sends the optional
   webhook, and deletes the uploaded files in a `finally` block.

## Module map (AI service)
`recognition/` sniff, entities · `security/` ssrf_guard, safe_fetch, safe_parse, redaction ·
`modules/` rules, text, text_model, ocr, extractors, image, qr, url, url_features, domain,
threat_intel, document, email_analyzer, categories · `fusion/` engine, actions · `xai/` linear ·
`llm/` explainer · `investigation/` agent · `intelligence/` similarity, graph · `api/` health, v1 ·
`schemas/` report (contract source of truth) · `training/` dataset download, training, model cards.

## Storage
`backend/gateway/src/store/`: one repository interface with a MongoDB implementation (Mongoose
schemas in `src/models/`, TTL indexes on `expiresAt`) and an in-memory implementation with the same
TTL semantics, used when `MONGODB_URI` is empty (development only; production requires MongoDB).
