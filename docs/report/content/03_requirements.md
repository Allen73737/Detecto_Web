# 3. Requirements and Analysis

## 3.1 Users

| User | What they need |
|---|---|
| Ordinary person | Paste or upload something suspicious and get a clear answer quickly, on a phone |
| Family member helping someone | A simple message to forward that explains the danger |
| Victim who lost money | Steps to take now, the 1930 helpline, and a complaint draft |
| Investigator / analyst | Group many pieces of evidence, see shared phone numbers and domains, review reports |
| Developer | An API and SDKs to add scam checks to their own app |
| Administrator | Manage users, organisations, review queues, models, feeds and privacy |

## 3.2 Functional requirements

| ID | Requirement | Where it is met |
|---|---|---|
| F1 | Accept text, links, screenshots, QR, PDF, DOCX, EML, ZIP in one box; no type selection | Scanner, recognition (4.4) |
| F2 | Recognise file type from content (magic bytes) and reject executables | Gateway upload validation, AI recognition |
| F3 | Show real progress of each analysis stage | Scan page, live step notes |
| F4 | Produce a verdict, risk score, findings with evidence, next steps and limitations | Report page, PDF |
| F5 | Keep risk score, model confidence, fraud probability and external evidence separate | Fusion engine, report UI |
| F6 | Detect Indian scam types and Hinglish wording | Rule set {{RULE_VERSION}} |
| F7 | Give a calibrated fraud probability for short messages | Fraud model (Chapter 6) |
| F8 | Check links safely: look-alikes, redirects, page, domain age, TLS, icons, feeds | URL module |
| F9 | Scan files with an antivirus engine | ClamAV module |
| F10 | Download the report as PDF | Gateway PDF service |
| F11 | Keep a private history in the browser | History page |
| F12 | Group reports into investigation cases with shared entities | Cases |
| F13 | Draft a cybercrime.gov.in complaint from a case | Complaint pack |
| F14 | Make a plain message to warn family | Warn family |
| F15 | Install as an app and receive shared content from other apps | PWA, share target |
| F16 | Developer API with keys, scopes, rate limits, webhooks, SDKs | Detecto API |
| F17 | Admin console with roles, audit log and review queues | Detecto Command |
| F18 | Human review before community data enters the scam database | Review queues |

## 3.3 Non-functional requirements

| Area | Requirement |
|---|---|
| Honesty | Never call content safe without evidence; unreadable means "inconclusive" |
| Privacy | Mask personal details before storage; delete uploads after analysis; expire reports after 24 h |
| Security | Never execute uploads; parse in isolated processes with limits; block SSRF |
| Speed | Text under 1.5 s; documents under 4 s; images and live link checks are slower (measured in 11.1) |
| Cost | Free to build and run; paid services only optional, behind settings |
| Accessibility | Keyboard use, screen-reader labels, polite announcements of progress |
| Maintainability | Typed code, automated tests on every change, one source of truth for the report format |
| Portability | Runs on Windows for development, Docker/Linux for deployment |

## 3.4 Constraints

- **No GPU and limited memory** on the development laptop (Intel Core i3-1115G4, 2 cores / 4
  threads, 7.7 GB RAM). The transformer model was therefore trained on free GitHub Actions runners.
- **Free tiers only** for deployment (Render, Vercel, MongoDB Atlas M0).
- **Public data only**, with licences that allow use and redistribution.

## 3.5 Hardware and software used

| Item | Details |
|---|---|
| Development machine | Windows 11, Intel Core i3-1115G4, 7.7 GB RAM, no GPU |
| Model training | GitHub Actions `ubuntu-latest` runner (CPU only, 16 GB RAM) |
| Languages | TypeScript (frontend, gateway), Python 3.11 (AI service) |
| Database | MongoDB 7 (in-memory store for development and tests) |
| Version control and CI | Git, GitHub, GitHub Actions |

## 3.6 Feasibility

- **Technical**: every component uses mature open-source software; the risky parts (OCR speed,
  transformer training) were measured and handled.
- **Economic**: zero cost; free hosting tiers and free data.
- **Legal and ethical**: datasets are CC BY 4.0 or Apache-2.0 and are credited; personal data is
  masked; the system advises but never accuses a person of a crime.

<<PAGEBREAK>>
