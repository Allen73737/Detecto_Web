# Detecto

**Check Before You Trust.** An AI-powered, multi-modal fraud and scam detection system (final-year B.Tech project). Free and open source.

Detecto is designed to explain *what* is suspicious about a message, link, image or document, *why*, the evidence behind each finding, and which findings are externally verified versus model-generated. It never calls content "safe" without evidence.

> **Current status: Phase 0 (foundation).** The three services run and talk to each other. No detection features exist yet. See [docs/roadmap.md](docs/roadmap.md).

## Architecture

```
Browser ──HTTP──▶ Gateway (Node/Express, :4000) ──HTTP──▶ AI service (FastAPI, :8000)
                         │
                         └──▶ MongoDB (:27017)
```

The browser only ever talks to the gateway. See [docs/architecture.md](docs/architecture.md).

| Folder | What | Stack |
| --- | --- | --- |
| `frontend/` | Public web app (SPA) | React 18, Vite, TypeScript, Tailwind, shadcn/ui |
| `backend/gateway/` | Public API gateway | Node 20, Express, TypeScript, Mongoose |
| `backend/ai-service/` | Analysis engine (internal) | Python 3.11, FastAPI, Pydantic v2 |

## Run locally (each service on its own)

Prerequisites: Node 20+, Python 3.11+. MongoDB is optional in Phase 0.

```bash
# 1. AI service (terminal 1)
cd backend/ai-service
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000

# 2. Gateway (terminal 2)
cd backend/gateway
copy .env.example .env            # macOS/Linux: cp .env.example .env
npm install
npm run dev                       # http://localhost:4000/health

# 3. Frontend (terminal 3)
cd frontend
copy .env.example .env
npm install
npm run dev                       # http://localhost:5173
```

## Run the whole stack with Docker

```bash
docker compose up --build
```

Frontend: http://localhost:5173 · Gateway: http://localhost:4000/health. The AI service is not published to the host.

## Checks

See [docs/testing.md](docs/testing.md). CI (`.github/workflows/ci.yml`) runs lint, format check, type check, tests and build for all three packages.

## Documentation

[architecture](docs/architecture.md) · [api](docs/api.md) · [scoring & fusion](docs/scoring-and-fusion.md) · [security](docs/security.md) · [privacy](docs/privacy.md) · [datasets & models](docs/datasets-and-models.md) · [testing](docs/testing.md) · [deployment](docs/deployment.md) · [roadmap](docs/roadmap.md)
