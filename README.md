# Detecto

**Check Before You Trust.** An AI-powered, multi-modal fraud and scam detection system (final-year
B.Tech project). Free and open source; runs entirely on free/open-source components.

Paste a message or link, or drop in a screenshot, QR code, PDF, Word document, email (.eml) or ZIP.
Detecto works out what it is and explains **what** is suspicious, **why**, the **evidence**, the
**risk**, **what to do next**, and which findings are **externally verified** versus
**model-generated**. It never calls content "safe" without evidence: unreadable files are reported
as "could not analyze".

> Status: Phases 0–9 built. See [docs/roadmap.md](docs/roadmap.md) for exactly what is verified,
> what is unverified on the development machine (Docker, CI, deployment, browser E2E), and which
> performance targets were missed.

## What is in the box
| | |
|---|---|
| **Detecto Web** (`frontend/`) | React 18 + Vite SPA: scanner, explained reports + PDF, history, investigations, digital safety suite, intelligence, developer portal, admin console |
| **Gateway** (`backend/gateway/`) | Express + TypeScript: public API, upload validation, TTL storage (MongoDB), auth/RBAC, cases, API keys, webhooks, audit |
| **Detecto AI** (`backend/ai-service/`) | FastAPI: recognition, OCR, QR, URL/domain intel behind an SSRF guard, threat feeds, document/email analysis + YARA, rules + trained classifier, fusion, explanations, investigation agent |
| **Detecto Guard** (`extension/`) | Manifest V3 browser extension |
| **SDKs** (`sdk/`) | Python and JS/TS clients |

Measured: the text classifier scores test F1 0.951 / PR-AUC 0.979 on the UCI SMS Spam
Collection; text analysis takes about 0.2–0.5 s on a laptop CPU. Details: [docs/testing.md](docs/testing.md),
[docs/datasets-and-models.md](docs/datasets-and-models.md).

## Run locally
Prerequisites: Node 20+, Python 3.11+. MongoDB is optional in development (an in-memory store is
used and data is lost on restart).

```bash
# 1. AI service
cd backend/ai-service
python -m venv .venv
.venv\Scripts\activate                  # macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
# OCR: install Tesseract, OR the pure-pip RapidOCR engine:
pip install -r requirements-rapidocr.txt && pip install --no-deps rapidocr_onnxruntime==1.3.24
python training/download_data.py && python training/train_text_model.py   # ~1 min
set DETECTO_INTERNAL_TOKEN=dev-token    # macOS/Linux: export DETECTO_INTERNAL_TOKEN=dev-token
uvicorn app.main:app --port 8000

# 2. Gateway (new terminal)
cd backend/gateway
copy .env.example .env                  # set INTERNAL_TOKEN=dev-token, ADMIN_EMAIL/ADMIN_PASSWORD
npm install
npm run dev                             # http://localhost:4000/health

# 3. Frontend (new terminal)
cd frontend
copy .env.example .env
npm install
npm run dev                             # http://localhost:5173
```

Whole stack in containers: `cp .env.example .env` (edit the secrets), then `docker compose up --build`
(unverified: no Docker on the development machine).

## Try it
Sample inputs are in [docs/samples](docs/samples) and the presentation flow is in
[docs/demo-script.md](docs/demo-script.md). With both backends running:
`node scripts/e2e-smoke.mjs` checks every sample against the real stack.

## Documentation
**Project report** (full, simple-English, with viva questions): [Word](docs/report/Detecto_Project_Report.docx) ·
[PDF](docs/report/Detecto_Project_Report.pdf). Rebuild it with `docs/report/build_report.py`.

[architecture](docs/architecture.md) · [api](docs/api.md) · [scoring & fusion](docs/scoring-and-fusion.md) ·
[security](docs/security.md) · [privacy](docs/privacy.md) · [datasets & models](docs/datasets-and-models.md) ·
[testing & performance](docs/testing.md) · [deployment](docs/deployment.md) · [roadmap](docs/roadmap.md) ·
[demo script](docs/demo-script.md)

## Not included (by design)
No deepfake detection, voice-scam detection, language detection, phishing simulator or quiz.

## Licence
Code: [MIT](LICENSE). Bundled training data keeps its own licence (CC BY 4.0, Apache-2.0); credits are in
[training/datasets](backend/ai-service/training/datasets/README.md) and [training/eval](backend/ai-service/training/eval/README.md).
