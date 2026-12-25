# 12. Project Status: Done So Far and Still To Do

"Done" means built, covered by automated tests, and run. "Built, not verified" means the code exists
but could not be run in the development environment; the reason is given.

## 12.1 Done

| Area | Status |
|---|---|
| Three-part architecture with one report contract | Done |
| Scanner for text, links, screenshots, QR, PDF, DOCX, EML, ZIP; paste screenshots | Done |
| Recognition by magic bytes; upload limits; zip-bomb protection | Done |
| Personal-data masking before storage | Done |
| Rule layer, {{RULE_COUNT}} rules including Indian scams and Hinglish | Done |
| Spam model (TF-IDF + logistic regression, calibrated) | Done |
| Fraud model with calibrated fraud probability; three transformers trained and compared; v5 adds real reported SMS and ships a three-member ensemble | Done |
| Model cards for every trained model, generated from the training results | Done |
| Defence against disguised text and a robustness benchmark (7 disguises) | Done |
| Scam campaigns from reviewed reports, with an evaluation on real scams | Done |
| Logo-based brand impersonation checks (no page rendering) | Done |
| WhatsApp chat export analysis (scam-script order, risky-message timeline) | Done |
| UPI ID, phone and e-mail reputation lookup from reviewed data | Done |
| On-device estimate from a distilled 554 KB model (website and extension) | Done |
| Explanation faithfulness test (deletion test) | Done |
| Model monitoring (PSI drift) in the admin console | Done |
| Usability study page and analysis | Instrument done; no participants yet |
| Shared rate limits through Redis for several gateway instances | Done (tested in CI with real Redis) |
| IEEE-style paper (`docs/paper/`, DOCX and PDF) | Done (author details to fill in) |
| Tamil, Telugu, Malayalam and Bengali | Planned: no openly licensed labelled scam data found |
| Specialised models for links, emails, job adverts and scam type, with three new datasets | Done |
| Separate Indian test set with brand-held-out adverts | Done (one labeller) |
| Link analysis: look-alikes, redirects, page checks, domain age, TLS, favicons | Done |
| Threat feeds: OpenPhish, Phishing.Database (no key needed), blacklist | Done |
| ClamAV antivirus, tested in CI against a real engine | Done |
| Email, PDF, Word, QR, image and ZIP analysis; scanned-PDF OCR | Done |
| Fusion with floors; four separate quantities; inconclusive verdict | Done |
| Explained report, PDF report, history, warn family | Done |
| Investigation cases, assistant, organisations, complaint pack | Done |
| Safety suite with breached-password check | Done |
| Intelligence: feeds, search, similarity, fraud graph, community reports | Done |
| Admin console with roles, audit log, review queues, model and privacy centres | Done |
| Developer API, scoped keys, webhooks, Python and JS SDKs | Done |
| Installable app with "Share to Detecto"; browser extension | Done (see 12.2) |
| Speed work: parallel lookups, result cache, compression, lazy loading | Done |
| CI on every change; model training workflow on GitHub Actions | Done |
| MIT licence; dataset credits | Done |
| This report, regenerated after every change | Done |

## 12.2 Built, not verified in this environment

| Item | Why not verified | How to verify |
|---|---|---|
| Automated Playwright tests | Could not launch a browser on the development machine (a manual Chrome check was done, Section 10.5) | `cd frontend && npm run e2e` on another machine |
| Docker images and Compose | Docker is not installed on the development machine | `docker compose up --build` |
| Deployment | Needs free accounts that only the student can create | Follow Section 11.4 |
| "Share to Detecto" on a phone | Needs the deployed HTTPS site and an Android phone | Install the app, share a message to it |
| Browser extension in Chrome | Not loaded into a real browser here | Load `extension/` as an unpacked extension |
| URLhaus feed | Needs a free abuse.ch key | Set `DETECTO_ABUSECH_AUTH_KEY` and `DETECTO_URLHAUS_EXPORT_URL` |
| Google Safe Browsing, VirusTotal, LLM rephraser | Need keys or a provider | Code and mocked tests exist; set the keys to enable |

## 12.3 Still to do to complete the project

1. **Deploy** to the free tiers and check the live site end to end.
2. **Run the browser tests** (Playwright) on a machine where a browser launches.
3. **Try the app and extension on real devices** (Android share, Chrome extension).
4. **Have a second person check the Indian test labels** and report agreement.
5. **Collect a larger set of real, recent Indian scam messages** (with permission and masking),
   label them with two people, and retrain; this is the most valuable improvement to the models.
6. **Measure OCR on large photos and Tesseract in Docker**; the sample screenshot takes 3 to
   5.5 s end to end once the service is warm.
7. **Fill in the report's personal details** (register number, department, college, guide) and the
   acknowledgement, and add screenshots of the running site after deployment.

## 12.4 Possible future work

- Shared rate limits across several servers (Redis) for larger deployments.
- A Safari version of the extension.
- More languages with real data (Tamil, Telugu, Malayalam, Bengali, Marathi).
- Email-address breach lookups (the Have I Been Pwned email API is paid).
- Automatic, reviewed retraining when enough checked feedback has been collected.

## 12.5 Development history

{{HISTORY}}

<<PAGEBREAK>>
