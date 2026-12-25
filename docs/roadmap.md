# Roadmap

Honest status of every feature. **Completed** = built, covered by automated tests, and run.
**Built, unverified** = code exists but could not be run on the development machine (reason given).
Last updated: 2026-12-13.

Development machine for every measurement below: Intel Core i3-1115G4 (2 cores / 4 threads),
7.7 GB RAM, Windows 11, no GPU, no Docker.

## Completed

### Phase 0 — Foundation
Repo layout, CLAUDE.md, docs, `.env.example` files, lint/format/typecheck/test tooling in every
package, GitHub Actions workflow, Dockerfiles, docker-compose.

### Phase 1 — Core platform (MVP)
- Scanner-first home page (paste text/URL, drag-and-drop multi-file, remove buttons, privacy notice,
  real "recent threat insights" strip from aggregate counts).
- Async scan lifecycle: `POST /api/v1/analyze` → 202 → polled stages → report → PDF (pdfkit).
- Content recognition by magic bytes; unsupported/unreadable inputs never treated as safe.
- Upload validation in the gateway (magic-byte allow-list, size/count limits, ZIP central-directory
  bomb checks, filename sanitisation); uploads deleted right after processing (tested).
- PII redaction before storage (emails, phones, cards (Luhn), bank accounts, Aadhaar, PAN, UPI).
- Text module: 28-rule transparent rule layer + trained classifier. Five candidates compared;
  TF-IDF + logistic regression chosen by validation PR-AUC (see `datasets-and-models.md`).
- OCR (Tesseract in containers, RapidOCR on Windows) with OpenCV preprocessing and per-region
  confidence; low confidence recorded as a limitation.
- URL module: lexical features, homoglyph/punycode/lookalike checks, safe redirect expansion, page
  checks (password forms on wrong domains), DNS/RDAP/TLS — all fetching through the SSRF guard with
  per-hop re-validation and IP pinning (tested incl. DNS-rebinding and metadata addresses).
- Threat intel: OpenPhish feed downloaded and matched locally (live-verified); key-gated Google Safe
  Browsing / VirusTotal / Spamhaus DBL (code + mocked tests; no keys available to run live).
- Fusion: noisy-OR with hard-evidence floors, `inconclusive`, four separate quantities.
- Explainability: highlighted rule spans, exact linear token contributions, modality contribution.
- Optional LLM rephraser (OpenAI-compatible: Groq/Ollama) with output validation and template
  fallback; **off by default and not run live** (no provider configured).
- Report page, history (localStorage, delete-all), About, Privacy.

### Phase 2 — Advanced detection
QR decoding (OpenCV) with UPI/payment deep-link flags; EML analysis (Authentication-Results SPF/DKIM/
DMARC, Reply-To/Return-Path mismatch, display-name spoofing, link-text mismatch, attachments);
PDF/DOCX analysis (JavaScript/launch actions, macros, remote templates, embedded objects, YARA);
ZIP handling with bomb limits (depth 1); image cues (payment-screenshot claims, editor metadata —
no deepfake or pixel forensics); domain intel with OS-resolver fallback; multi-file correlation.

### Phase 3 — Investigation assistant
Case workspace (evidence snapshots, entities, timeline, notes, status, priority, export to Markdown),
and a deterministic agent that calls existing tools and separates verified facts / model inferences /
unresolved questions, with a tool-call log.

### Phase 4 — Digital safety suite
Hub + 8 centers (email, website, document, QR & payment, identity, account, social, financial) on the
shared scanner, a local-only security checklist, a local-only password estimator, and an activity
center. Breach checking is labelled **Planned**.

### Phase 5 — Detecto Intelligence
Feed status and trends, threat explorer (local feed search), similarity search (TF-IDF char n-grams
over the UCI spam corpus + reviewed scam DB), evidence-only fraud graph (NetworkX + Cytoscape.js),
community reports that enter the scam DB only after human review.

### Phase 6 — Detecto Command (admin)
JWT + bcrypt auth, roles (user/analyst/admin), audit log, and modules: overview, live monitor,
threat intel (refresh), investigations, community review, scam DB, two-person blacklist review,
feedback review + CSV export (manual retraining), model control, evaluation lab (re-runs the model),
dataset lab, experiment lab, fusion monitor, security operations, users, API/extension keys, privacy
center. Organisations: admins create organisations and assign users; cases created by a member are
shared with every member of the same organisation (others still get 404). Deleting an organisation
unassigns its members and returns shared cases to their creators. Gateway tests cover sharing,
isolation and deletion.

### Phase 7 — Detecto Guard (extension)
MV3 extension (`extension/`): context menu on selection/link/page, popup, options page with
runtime host-permission request, no content scripts. Unit tests pass. **Not loaded in a real
browser** (see "Not verified").

### Phase 8 — Detecto API
Scoped API keys (hashed), per-key rate limits, `/api/v1/analyze/{text,url,image,qr,email,document}`
with `wait=true`, reports, history, feedback, domains, investigations, OpenAPI 3.1 document, developer
portal with playground, HMAC-signed webhooks through an SSRF guard, Python and JS SDKs (tested).

### Phase 9 — Optimisation and readiness (partial)
Benchmarks, a 50-concurrent load test, poll-retry resilience, status-poll rate limiting, OCR tuning,
Render/Vercel/Cloudflare configs, demo script and samples. Numbers: `docs/testing.md`.

### Dossier redesign and two former "Planned" items
- **Visual identity**: a dark green-to-black night theme (default; a mint-white day theme is one
  click away), a deep emerald signal colour, orange (not yellow) for caution, full-width layout and
  mixed-case Archivo display type (OFL, self-hosted). The logo is the D of Detecto drawn as an
  eye (emerald D, iris and pupil): the D draws in, the pupil looks around, and on hover the eye
  blinks and the pupil becomes a check. It is used in the header, footer, closing call-to-action,
  favicon, PDF report and extension. The home hero fills
  the first screen, with the scanner running its full height (expandable to full screen, Esc
  closes it); viewfinder brackets around it close in while you type. "How it works" and the
  closing call-to-action are full-width deep-emerald bands. No glassmorphism: every card, panel and dialog uses one solid `.surface` (solid fill,
  hairline border, one radius, one shadow); clickable cards lift on hover, static panels only light
  their border. Buttons and chips have press feedback. Motion: an emerald bar sweeps the top on
  page change, cards rise in as they scroll into view (scroll-driven CSS, where supported), the
  nav highlight glides to the hovered link, a back-to-top button shows scroll progress, and a
  hand-drawn underline draws under "Trust.". The Developers page is two columns: quick start
  (cURL / Python / JavaScript tabs with copy), endpoints and playground on the left, a sticky
  sign-in / account panel on the right.
- **Scanned PDFs**: when a PDF has almost no text layer and no readable embedded images, page 1 is
  rendered with pypdfium2 (≤ 150 DPI, ≤ 2 MP) and read with OCR. Measured here: ≈ 18 s with a warm
  OCR engine, ≈ 55 s cold. Unit tests mock OCR; one real end-to-end run read the test page correctly.
  Pages 2..N (default `DETECTO_MAX_OCR_PAGES=3`) are then OCR'd one page per isolated, time-limited
  parse, stopping once `DETECTO_OCR_TOTAL_BUDGET_S` (default 90 s) is spent; unread pages are listed
  as a limitation. Unit tests mock OCR.
- **Breached-password check** (Safety → Accounts): k-anonymity against the free, keyless Have I Been
  Pwned range API. The browser hashes the password (SHA-1) and sends only the first 5 hex characters
  to the gateway (POST, so it is not in URLs/logs), which proxies the request. Flag
  `PWNED_PASSWORDS_ENABLED` (default on). Gateway tests mock the upstream; the live range API was
  reached from this machine and returned the expected format.

### Site completeness
- **FAQ** (`/faq`): collapsible answers on using Detecto, reading a report (risk score is not a
  probability, low risk is not "safe") and privacy. **Terms of use** (`/terms`): what Detecto is and
  is not, your content, acceptable use, no warranty. Both are linked from the footer and the command
  palette; app tests render both.
- **Route code-splitting**: Report, Scan, Cases, Safety, Intelligence, Developers and Admin load on
  demand; the initial JavaScript bundle fell from 1,604 KB to 527 KB (171 KB gzipped), with charts
  and the fraud graph only fetched on pages that use them.

### Speed and everyday use
- **Installable app + "Share to Detecto"**: web manifest, generated icons (incl. maskable) and a
  hand-written service worker. On Android, installing the app adds Detecto to the share sheet: shared
  text, links and screenshots open `/share`, prefilled in the scanner (nothing is sent until the user
  presses Analyze; shares older than 10 minutes are discarded). The worker caches hashed assets and
  the app shell for instant repeat loads and offline start; `/api` is never cached. An install button
  appears when the browser offers installation. Unit-tested with a fake Cache Storage; **not yet
  installed on a real phone** (iOS does not support share targets).
- **Paste screenshots**: Ctrl+V of a copied image in the scanner attaches it as
  `pasted-screenshot-HHMMSS.png`; pasted text is unaffected.
- **Instant repeat checks**: the AI service keeps a SHA-256 fingerprint of each submission with its
  finished (redacted) report for 30 minutes (`DETECTO_RESULT_CACHE_TTL_S`, 0 = off, max 500). An
  identical submission returns at once with a new report id, and the report states the reuse.
  Inconclusive results are never cached.
- **India-specific rules (rules-1.1.0)**: 11 new rules (courier contraband, APK installs, reward
  points, e-challan/FASTag, SIM swap, wrong-transfer refunds, sextortion, money mules, insurance
  bonus fees, Hinglish threats and OTP requests) and two new categories (sextortion, money mule)
  with specific advice. 24 tests, including benign look-alikes.
- **Live step notes**: the scan page shows what the active step is doing ("Opening PDF 1 of 2",
  "Reading page 2 of 3 with OCR", "Checking 3 link(s)"), announced politely to screen readers. Notes
  use generic labels, never file names or content. The gateway now persists every progress change,
  not only stage changes, so the bar moves within long stages.
- **Warn family**: each report has a short plain-language message (verdict, up to three reasons,
  one action, the 1930 helpline) with Send on WhatsApp, native Share and Copy. It contains no
  report link, none of the checked text and no score, and never calls content "safe".
- **Complaint pack (cybercrime.gov.in)**: a case's "Report it (1930)" tab drafts a complaint:
  suggested portal category (labelled a suggestion), a description built from the findings,
  suspect identifiers (flagged when partly masked, with an instruction to copy full values from
  the original messages), evidence list, checklist, and clearly marked fields only the victim can
  fill (amount, UTR ID, date). Copy per field, download as text, call 1930. Detecto files nothing.
- **Fake-login-page icons**: for fetched pages not on an official brand domain, Detecto flags
  pages that load their icon straight from a brand's official domain (hotlinking), and pages whose
  own icon's 64-bit dHash is within 5 bits of a brand's official icon. Reference hashes for 30 of 45
  brands were built from the official sites (`scripts/build_favicon_refs.py`, `data/favicon_refs.json`;
  the rest are SVG-only or unreachable); the closest two brands are 10 bits apart. Icons are
  fetched only from the page's own site (declared in external transmissions), bitmap only, ≤ 100 KB.
  Live run on three ordinary sites: icons hashed, no false matches. **Not yet seen on a real
  phishing page.**
- **Speed pass (measured on this machine)**:
  - Link checks overlap the page fetch with domain lookups, and DNS/RDAP/TLS run in parallel;
    several links in one message are checked concurrently. python.org: 15.1 s -> 7.1 s; github.com
    5.9 s; same domain-age and TLS results.
  - Repeat submissions come from the result cache: the sample scam screenshot 7.0 s -> 1.7 s end
    to end (live stack, including a slow shell polling loop).
  - Gateway first status poll after 100 ms (was 400 ms); text checks in the live smoke test now
    finish in about 0.35 s (were about 0.65 s).
  - JSON responses are Brotli/gzip-compressed with Node's built-in zlib: a live report 12.8 KB ->
    3.9 KB.
  - Browser: the scan page hands the fetched report to the report page (no second request), polls
    every 400 ms (was 700 ms), route chunks preload on idle, nav hover/focus and on submit (skipped
    on data-saver / 2G), queries stay fresh for 30 s, and an unused italic font file set was dropped.

### Fraud probability, antivirus and more threat intelligence (Dec 2026)
- **Calibrated fraud model**: fraud vs. not fraud (adverts are not fraud), trained on real SMS with
  smishing labels (CC BY 4.0) plus audited synthetic Indian scams and 165 real Indian adverts; masked
  text; near-duplicate-grouped 70/15/15 split; TF-IDF logistic regression, two fine-tuned DistilBERT
  models (int8 ONNX, trained on GitHub Actions) and an equal-weight ensemble compared by a rule fixed
  in advance (validation PR-AUC); Platt calibration; tested once on the held-out split and on a
  separate hand-labelled Indian set with seen/unseen brands. `fraudProbability` is now filled for
  short messages (4-120 words, Latin or Devanagari script) and null otherwise. Occlusion
  explanations. Results: `backend/ai-service/training/reports/` and Chapter 6 of the project report.
  The Indian set was labelled in one AI-assisted pass, not double-checked.
- **Specialised models** (release `feature-models-v2`, Dec 2026): link, email, job-advert and scam-type
  models with three new datasets; numbers and limits in Section 6.11 of the project report. ML is
  deliberately not used for look-up facts, security checks or the final risk score (Section 6.14).
- **Fraud model v5 and feature models v3** (releases `fraud-model-v5`, `feature-models-v3`,
  2026-12-18): real reported SMS from Scam Shield (CC BY 4.0) added to fraud and scam-type training;
  a third transformer (multilingual MiniLM) fine-tuned; the fixed rule shipped a three-member
  ensemble (TF-IDF + DistilBERT + MiniLM). On an independent real-SMS test, real scams caught went
  from 62% (v4) to 90%. Trade-offs, stated in Chapter 6: Indian-set false alarms 17 -> 23, and the
  scam-type model's Indian unseen accuracy 90% -> 76% (real-scam typing 83%, rules 15%).
  Auto-generated model cards for every model (Section 6.13).
- **Robustness, campaigns, logos, chats, reputation** (2026-12-25): text normalisation against
  disguised scams with a 7-disguise benchmark (Section 6.15); scam campaigns from reviewed reports
  (Section 6.16); logo-based impersonation checks; WhatsApp chat export analysis; UPI/phone/e-mail
  reputation lookup. Evaluations run on GitHub (`evaluate.yml`, tag `eval-v*`) because the laptop
  cannot hold the transformer ensemble in memory while testing.
- **Distillation, faithfulness, monitoring, study, Redis, paper** (2026-12-26): 554 KB on-device
  student model in the website and extension (Section 6.18); explanation deletion test (6.17); PSI
  drift monitor; anonymous usability study page (no participants yet); Redis-shared rate limits;
  IEEE-style paper in `docs/paper/`.
- **ClamAV antivirus** over clamd INSTREAM; infected files are never opened (risk floor 95); a
  missing or failed scan is a limitation, never clean. CI runs it against a real ClamAV container
  with the EICAR test file.
- **Phishing.Database** (MIT, no key): 393,234 active phishing domains (live download, 2026-12-13) stored as 8-byte hashes;
  a match is strong but not proof (floor 65); official brand and shared-hosting domains are ignored.
- **MIT licence**, dataset credits, and a full project report (DOCX + PDF) in `docs/report/`,
  regenerated from the measured result files after every change.

## Not verified on this machine (honest gaps)
- **Real browser**: checked by hand in Chrome on 2026-12-13 (scan, report, case, complaint draft, main
  pages, phone width); see Section 10.5 of the project report. PDF download, admin, sign-in and upload
  were not clicked through.
- **Playwright end-to-end suite** (`frontend/e2e/`): written, but every browser (installed Chrome,
  Edge, and Playwright's bundled Chromium) timed out at launch in this environment. Run it on your
  machine: start the AI service + gateway, then `cd frontend && npm run e2e`. The same five flows
  were exercised against the real stack by `scripts/e2e-smoke.mjs` (all passed).
- **Docker / docker-compose**: Docker is not installed here; images have never been built.
- **Deployment**: nothing is deployed (needs free accounts on Render/Vercel/Atlas).
- **URLhaus**: since 21 Oct 2026 its exports need a free abuse.ch Auth-Key; the feed is off until
  `DETECTO_ABUSECH_AUTH_KEY` and `DETECTO_URLHAUS_EXPORT_URL` are set.
- **Key-gated sources and LLM explainer**: implemented with mocked tests, never called live.
- **Browser extension in a browser**: not side-loaded in Chrome/Firefox here.

## Targets not met (measured)
- Multimodal under ~4 s, re-measured 2026-12-13: OCR of the 900 x 520 sample screenshot takes
  2.0-3.7 s; the whole scan takes 3.2-5.5 s when warm and 11-12 s for the first one after start-up
  (was 7-36 s), so the target is met only when warm; larger photos and multi-page scans are slower. Live link checks take 3.0-4.9 s (python.org 4.9 s,
  github.com 3.8 s, wikipedia.org 3.0 s; was ≈ 15 s): close, but not always met.
- 50 concurrent scans: all 50 succeeded, but p50 end-to-end latency rose to ≈ 23 s (single AI
  process, 4 scan threads, 2-core CPU).

## Planned (not built)
Tamil, Telugu, Malayalam and Bengali (no openly licensed fraud-labelled data found); usability study
results (needs participants); multi-instance AI service (sticky routing).
Per-organisation data partitioning beyond shared cases; email-address
breach lookup (HIBP's email API needs a paid key); Safari extension; Redis-backed shared rate
limits for multi-instance deployments.

## Out of scope (will not be built)
Deepfake detection, voice-scam detection, language detection, phishing simulator, security quiz.
