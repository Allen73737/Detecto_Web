# Detecto Gateway

Node 20 + Express + TypeScript. The only backend the browser talks to; it forwards work to the internal AI service.

**Phase 0 status:** `GET /health` (reports AI-service and MongoDB status), request IDs, Helmet, strict CORS allow-list, fair-use rate limit on `/api`, standard error shape, content-free Pino logs. No analysis routes yet.

## Run (dev)

```bash
cp .env.example .env   # Windows: copy .env.example .env
npm install
npm run dev            # http://localhost:4000/health
```

## Checks

```bash
npm run lint && npm run format:check && npm run typecheck && npm test && npm run build
```
