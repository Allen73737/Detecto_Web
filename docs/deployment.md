# Deployment (free tiers)

**Status: configured, not deployed.** Deploying needs free accounts that only you can create.
The configs below have not been exercised.

| Component | Target | Config |
|---|---|---|
| Frontend | Vercel or Cloudflare Pages (static) | `frontend/vercel.json`, `frontend/public/_redirects`; build `npm run build`, output `dist`, env `VITE_API_BASE_URL=https://<gateway>` |
| Gateway | Render (Docker, free) | `render.yaml` service `detecto-gateway` |
| AI service | Render (Docker, free) | `render.yaml` service `detecto-ai`; the image installs Tesseract and trains the text model at build time |
| Database | MongoDB Atlas M0 | `MONGODB_URI` on the gateway |

## Steps
1. **Atlas**: create an M0 cluster and a database user; allow Render's egress (or 0.0.0.0/0 with a
   strong password); copy the connection string.
2. **Render**: New → Blueprint → select the repo (it reads `render.yaml`). Set the secret env vars:
   - the same random `DETECTO_INTERNAL_TOKEN` / `INTERNAL_TOKEN` on both services;
   - `AI_SERVICE_URL`, `MONGODB_URI`, `CORS_ORIGINS` (your frontend origin);
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD`.
3. **Vercel**: import `frontend/` as the project root, set `VITE_API_BASE_URL`, deploy.
4. Open the frontend; the header status should read "All systems operational". Sign in at `/admin`.
5. Optional: set `DETECTO_ABUSECH_AUTH_KEY` + `DETECTO_URLHAUS_EXPORT_URL` (free abuse.ch Auth-Key)
   to enable URLhaus, and key-gated sources (`DETECTO_GOOGLE_SAFE_BROWSING_KEY`, …).

TLS: Render and Vercel terminate HTTPS with modern TLS (1.3 supported). Do not expose the AI service
without `DETECTO_INTERNAL_TOKEN`.

## Free-tier behaviour
- Cold starts (the AI service loads the model and warms the OCR workers): the UI shows real progress,
  and the gateway retries status polls. `SCAN_TIMEOUT_MS` is raised to 300 s in `render.yaml`.
- 512 MB memory caps: one parse worker may be needed; OCR is the heaviest step.
- No GPU: all models are CPU-only (TF-IDF + logistic regression ≈ 6 ms/message).

## Local containers
`cp .env.example .env` (change the secrets), then `docker compose up --build`.
Frontend http://localhost:5173, gateway http://localhost:4000. **Not verified**: Docker was not
available on the development machine.

## Backups and retention
User submissions expire automatically (TTL indexes). Back up only the durable collections
(`users`, `apiKeys`, `scamEntries`, `blacklist`, `auditLogs`, `aggregates`):
`mongodump --uri "$MONGODB_URI" --collection <name>`. Atlas M0 has no automated backups.
