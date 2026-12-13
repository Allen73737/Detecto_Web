# API reference

Base URL (local): `http://localhost:4000`. Machine-readable spec: `GET /api/v1/openapi.json`
(OpenAPI 3.1; the `Report` schema is generated from the AI service's Pydantic models).

Errors always look like `{ "error": { "code": "…", "message": "…", "requestId": "…" } }`.
Every response has an `X-Request-Id` header. Stack traces are never returned.

## Public endpoints (no account; fair-use limits per IP)
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | Gateway + AI service + database status |
| POST | `/api/v1/analyze` | JSON `{ text }` or multipart (`text`, `files[]`). Returns **202** `{ scanId }`. Text ≤ 10,000 chars; ≤ 10 files, 15 MB each. 15 scans/min/IP |
| GET | `/api/v1/scans/:id` | `{ id, status, stage, progress, reportId, error }` — stages `queued → recognizing → extracting → analyzing → fusing → reporting → done / failed` |
| GET | `/api/v1/reports/:id` | Full report (see [report contract](#report-contract)) |
| GET | `/api/v1/reports/:id/pdf` | PDF report |
| DELETE | `/api/v1/reports/:id` | Only by the session (`X-Detecto-Session`) or API key that created it |
| POST | `/api/v1/feedback` | `{ reportId, rating: correct|incorrect|unsure, comment? }` → human review queue |
| GET | `/api/v1/history` | Reports of the anonymous session (`X-Detecto-Session`) |
| GET/POST/PATCH/DELETE | `/api/v1/cases[...]` | Investigation cases owned by the session/user/key: notes, `evidence` (attach `reportId`), `assistant`, `export`, `complaint` (cybercrime.gov.in draft; `?format=txt` to download; 409 without evidence) |
| GET | `/api/v1/intel/overview` · `/intel/search?q=` · `/intel/graph` | Feed status + trends, local feed search, evidence-only fraud graph |
| POST | `/api/v1/intel/similar` | `{ text }` → similar known scam/spam messages |
| POST | `/api/v1/community-reports` | `{ text, category, url? }` → review queue |
| GET | `/api/v1/domains/:domain` | Lookalike check, feed listings, DNS/RDAP/TLS facts |

## Accounts (staff and developers)
`POST /api/v1/auth/register` (when `ALLOW_REGISTRATION=true`), `POST /api/v1/auth/login` →
`{ token }`, `GET /api/v1/auth/me`. Send `Authorization: Bearer <token>`.

Developer keys: `GET/POST /api/v1/developer/keys`, `DELETE /api/v1/developer/keys/:id`,
`POST /api/v1/developer/keys/:id/webhook { url | null }` (returns the signing secret once).

## Detecto API (API key in `X-API-Key`, per-key rate limit, scopes)
| Method | Path | Scope |
|---|---|---|
| POST | `/api/v1/analyze/{text,url,image,qr,email,document}` (`?wait=true` waits ≤ 25 s) | `analyze` |
| GET | `/api/v1/api/scans/:id`, `/api/v1/api/reports/:id` | `reports:read` |
| GET | `/api/v1/api/history` | `history:read` |
| POST | `/api/v1/api/feedback` | `feedback:write` |
| GET | `/api/v1/api/domains/:domain` | `domains:read` |
| * | `/api/v1/investigations[...]` (same operations as `/cases`) | `investigations` |

Webhooks (when `WEBHOOKS_ENABLED=true`): `POST` to your URL with
`{ event: scan.completed|scan.failed, scanId, reportId, verdict, riskScore, at }` and
`X-Detecto-Signature: sha256=HMAC_SHA256(secret, rawBody)`. Verify with `verify_webhook` /
`verifyWebhook` from the SDKs.

SDKs: `sdk/python` (`from detecto import Detecto`) and `sdk/js` (`import { Detecto } from 'detecto-sdk'`).

## Admin (`/api/v1/admin/*`, Bearer token; analyst or admin)
overview, live, metrics, intel (+refresh), cases, users, feedback (+review, export), community-reports
(+review), scam-entries, blacklist (+review), models (+evaluate), datasets, experiments, fusion,
api-keys, privacy (+purge-expired, delete report), audit. All mutations are audit-logged.

## Report contract
Source of truth: `backend/ai-service/app/schemas/report.py`. Generated mirrors:
`frontend/src/lib/contract.ts`, `backend/gateway/src/types/contract.ts`,
`backend/ai-service/contract/report.schema.json` (`python scripts/gen_contract.py --check` in CI).

Key fields: `verdict` (low…critical | inconclusive), `riskScore` (0–100 heuristic, **not a
probability**), `modelConfidence`, `fraudProbability` (calibrated estimate for short messages from the fraud model; null for
links, images without text and long documents), `externalEvidenceStrength`, `category`, `executiveSummary`, `findings[]`, `evidence[]` (each
with `kind`: verified_external | model_inference | rule_match, source, timestamp, confidence),
`explanations` (highlighted spans, feature and modality contributions), `technical`,
`limitations[]`, `recommendedActions[]`, `externalTransmissions[]`, `entities[]`, `inputs[]`
(with detected modalities, status and redacted text).

## Internal AI service (gateway only, `X-Internal-Token`)
`POST /v1/jobs`, `GET/DELETE /v1/jobs/:id`, `GET /v1/domains/:d`, `POST /v1/investigate`,
`POST /v1/similar`, `POST /v1/graph`, `POST /v1/entities`, `/v1/intel/{status,refresh,search}`,
`/v1/models`, `POST /v1/models/evaluate`, `/v1/datasets`, `/v1/experiments`, `/v1/fusion/config`.
