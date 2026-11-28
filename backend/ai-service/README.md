# Detecto AI Service

FastAPI service that will host the analysis engine (recognition, detection modules, fusion, explainability). Only the gateway calls it; it should never be exposed to browsers directly.

**Phase 0 status:** `GET /health`, request-ID propagation, standard error shape. No analysis yet.

## Run (dev)
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --reload --port 8000
```

## Checks
```bash
ruff check . && ruff format --check . && mypy app && pytest
```

Config: environment variables prefixed `DETECTO_` (see `.env.example`).
