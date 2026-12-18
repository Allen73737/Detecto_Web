# 9. Implementation

## 9.1 Technologies used and why

**Frontend**

| Technology | Version | Why it was chosen |
|---|---|---|
| React | 18 | Component-based UI; large ecosystem |
| Vite | 5 | Very fast development server and build |
| TypeScript | 5 | Catches mistakes before the code runs |
| Tailwind CSS | 3 | Consistent styling with small CSS output |
| TanStack Query | 5 | Fetching, caching and polling server data |
| React Router | 7 | Pages and navigation in a single-page app |
| Framer Motion | 11 | Smooth, reduced-motion-aware animation |
| Recharts, Cytoscape.js | 2, 3 | Charts and the fraud graph |
| react-dropzone, react-hook-form, Zod | 14, 7, 4 | File drop, forms, validation |
| Vitest, Testing Library, Playwright | 2, 16, 1 | Unit, component and browser tests |

**Gateway**

| Technology | Version | Why |
|---|---|---|
| Node.js + Express | 20 / 4 | Simple, widely used web server |
| TypeScript, Zod | 5 / 4 | Typed code and request validation |
| Mongoose (MongoDB) | 8 | Database access with TTL indexes |
| Multer | 2 | Streaming file uploads |
| Helmet, express-rate-limit, cors | 8 / 7 / 2 | Security headers, abuse limits, CORS |
| bcryptjs, jsonwebtoken | 2 / 9 | Password hashing and sessions |
| PDFKit | 0.15 | PDF reports |
| Pino | 9 | Fast, content-free structured logs |
| Vitest, Supertest, mongodb-memory-server | 2 | API tests, including against a real MongoDB |

**AI service**

| Technology | Why |
|---|---|
| Python 3.11, FastAPI, Uvicorn, Pydantic 2 | Fast typed API; Pydantic defines the report contract |
| scikit-learn, NumPy, joblib | TF-IDF, logistic regression, metrics, model files |
| PyTorch + Hugging Face Transformers (training only) | Fine-tuning DistilBERT, multilingual DistilBERT and multilingual MiniLM |
| ONNX Runtime + tokenizers (runtime) | Running the 8-bit transformer quickly without PyTorch |
| OpenCV, Pillow, Tesseract / RapidOCR, wordninja | Image cleaning, OCR, QR decoding, word re-splitting |
| pypdf, pypdfium2, python-docx | Reading and rendering PDF and Word files |
| yara-python | Pattern rules for risky documents |
| dnspython, httpx, tldextract | DNS, safe HTTP fetching, domain parsing |
| NetworkX | The fraud graph |
| ClamAV (clamd) | Antivirus engine, over a socket |
| pytest, ruff, mypy (strict) | Tests, linting and type checking |

**Infrastructure:** Git and GitHub; GitHub Actions for CI and model training; Docker and Docker
Compose; Render (backend), Vercel or Cloudflare Pages (frontend), MongoDB Atlas (database) for free
deployment.

## 9.2 Folder structure

```
Detecto/
  frontend/            React website (src/routes = pages, src/components, src/lib/api.ts)
  backend/gateway/     Express API (routes, middleware, services, store, models, tests)
  backend/ai-service/  FastAPI service
    app/
      recognition/     file-type sniffing, entity extraction
      security/        SSRF guard, safe fetch, isolated parsing, redaction
      modules/         rules, text, fraud_model, text_model, url, domain, favicon,
                       threat_intel, antivirus, ocr, extractors, document, email, qr, image
      fusion/          engine (noisy-OR), actions (summary and next steps)
      xai/             linear explanations
      investigation/   investigation assistant
      intelligence/    similarity search, fraud graph
      schemas/         report contract (source of truth)
      pipeline.py      the five stages
      jobs.py          background jobs and the result cache
    training/          datasets, data preparation, training scripts, reports, eval set
    scripts/           contract generator, benchmark, favicon references, model download
    tests/             pytest suites
  extension/           browser extension (Manifest V3)
  sdk/python, sdk/js   API client libraries
  docs/                documentation, including this report (docs/report)
  .github/workflows/   ci.yml (every change), train-fraud-model.yml (model training)
```

## 9.3 Key algorithms in short

**Noisy-OR fusion** (`fusion/engine.py`):

```
groups = group signals by finding; e[g] = max(strength x confidence) in group g
risk   = 100 x (1 - product over g of (1 - e[g]))
risk   = max(risk, highest hard-evidence floor)
verdict = band(risk), or "inconclusive" if nothing could be analysed
```

**Fraud probability** (`modules/fraud_model.py`):

```
margin = model score for the masked message      (log-odds; ensemble = mean of members)
p      = 1 / (1 + exp(-(a x margin + b)))        (a, b fitted on the validation split)
shown only if 4 <= words <= 120 and the script is Latin or Devanagari
```

**Grouped split** (`training/fraud_data.py`): character 4-gram TF-IDF vectors; link two messages if
cosine similarity >= 0.75; connected components become groups; groups are shuffled (seed 42) and
assigned to test and validation until each holds 15% of its source-and-label stratum.

**Favicon dHash** (`modules/favicon.py`): shrink the icon to 9 x 8 grey pixels; each bit says whether
a pixel is brighter than its right-hand neighbour (64 bits); two icons match when at most 5 bits
differ.

**Result cache key** (`jobs.py`): SHA-256 over the text's hash, the sorted hashes of every file and the
blacklist, so file names and order do not matter but content does.

## 9.4 Coding standards

- Strict typing everywhere (TypeScript strict; mypy strict for the AI service).
- Linters and formatters (ESLint and Prettier; Ruff) run in CI and must pass.
- Regular expressions are written with editor tools, not shell scripts, to avoid escaping mistakes.
- Small commits with clear messages, all authored by Allen73737.

<<PAGEBREAK>>
