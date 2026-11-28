# Deployment

**Status: Planned (Phase 9).** Nothing is deployed yet. Targets are all free tiers:

| Component | Target | Notes |
| --- | --- | --- |
| Frontend | Vercel or Cloudflare Pages | Static Vite build; set `VITE_API_BASE_URL` at build time; SPA fallback to `index.html` |
| Gateway | Render or Railway | Set `CORS_ORIGINS` to the frontend origin; `AI_SERVICE_URL` to the private AI-service URL |
| AI service | Render or Railway | CPU only, no GPU; expect cold starts and memory caps |
| Database | MongoDB Atlas free tier (M0) | TTL indexes for automatic deletion |

## Free-tier degradation plan
- Asynchronous scans with polling, so cold starts and slow requests do not break the UI.
- The frontend status indicator shows `degraded` or `offline` honestly when a dependency is unavailable.
- Models will be optimised for CPU (quantization or distillation) in Phase 9.

## Local container run
`docker compose up --build`. See the root README. (This has not been verified in Phase 0 because Docker was not installed on the development machine.)
