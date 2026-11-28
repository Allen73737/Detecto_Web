# API reference

Base URL (local): `http://localhost:4000`. All errors use one shape:

```json
{ "error": { "code": "NOT_FOUND", "message": "…", "requestId": "…" } }
```

Every response carries an `X-Request-Id` header. Stack traces are never returned.

## Implemented (Phase 0)

### `GET /health` (gateway)
Not rate limited. Example:
```json
{
  "status": "ok",
  "service": "gateway",
  "version": "0.1.0",
  "time": "2026-11-29T10:00:00.000Z",
  "uptimeSeconds": 42,
  "dependencies": {
    "aiService": { "status": "up", "latencyMs": 4 },
    "database": { "status": "disabled", "detail": "MONGODB_URI not set" }
  }
}
```
`status` is `ok` or `degraded`. Dependency `status` is `up`, `down` or `disabled`.

### `GET /health` (AI service, internal)
```json
{ "status": "ok", "service": "ai-service", "version": "0.1.0", "time": "…" }
```

### Error codes so far
| Code | HTTP | When |
| --- | --- | --- |
| `NOT_FOUND` | 404 | Unknown route |
| `INVALID_JSON` | 400 | Malformed JSON body |
| `PAYLOAD_TOO_LARGE` | 413 | JSON body over 100 kB |
| `RATE_LIMITED` | 429 | Fair-use limit exceeded on `/api/*` |
| `INTERNAL_ERROR` | 500 | Unexpected error (details only in server logs, by error type) |

## Planned (Phase 1)
`POST /api/v1/analyze`, `GET /api/v1/scans/:id`, `GET /api/v1/reports/:id`, `GET /api/v1/reports/:id/pdf`, `POST /api/v1/feedback`.
