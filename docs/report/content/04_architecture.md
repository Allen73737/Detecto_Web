# 4. System Architecture and Design

## 4.1 Overview

Detecto is made of three programs that run separately and talk only over HTTP:

![Figure 4.1 System architecture](architecture)

| Part | Technology | Job |
|---|---|---|
| **Frontend** (Detecto Web) | React 18, Vite, TypeScript, Tailwind CSS | Everything the user sees: scanner, reports, cases, safety centres, intelligence, developer portal, admin console |
| **Gateway** | Node.js, Express, TypeScript, MongoDB | The only public entry point: validates input, enforces limits, accounts and roles, stores scans and reports, makes PDFs, runs cases, API keys, webhooks, audit log |
| **AI service** (Detecto AI) | Python 3.11, FastAPI | All analysis: recognition, extraction, OCR, rules, models, links, feeds, antivirus, fusion, explanations |

**Why three parts?** Each uses the best language for its job (Python has the best ML and document
libraries; Node/React suit the web). The browser can only reach the gateway, and only the gateway
can reach the AI service (it must send a secret `X-Internal-Token`). So even if someone finds the AI
service's address, they cannot use it directly.

## 4.2 One source of truth for the report format

The report is a large JSON object. Its structure is defined once, as Pydantic models in
`backend/ai-service/app/schemas/report.py`. A script (`scripts/gen_contract.py`) generates the
TypeScript types used by the gateway and the frontend and a JSON Schema file. CI fails if anyone edits
one copy by hand (`--check`). This prevents the three parts from drifting apart.

## 4.3 The life of a scan

1. The user submits content. The frontend calls `POST /api/v1/analyze`.
2. The gateway checks the request: real file types (magic bytes), sizes, counts, ZIP bombs, rate
   limits. It saves files under random names, creates a **scan** record, and replies **202 Accepted**
   with a scan ID straight away (the work happens in the background).
3. The gateway's orchestrator sends the job to the AI service (`POST /v1/jobs`) with the current
   human-reviewed blacklist, then polls it, copying each stage and step note into the scan record.
4. The frontend polls `GET /api/v1/scans/:id` every 0.4 seconds and shows the real stage, progress
   and notes.
5. When the AI service finishes, the gateway stores the **report** (expires after 24 hours), updates
   daily counts (no content), sends a webhook if a developer asked for one, and deletes the uploaded
   files.
6. The frontend shows the report; it has already fetched it, so the report page appears at once.

![Figure 4.2 The five analysis stages](pipeline)

## 4.4 The AI pipeline in detail

`backend/ai-service/app/pipeline.py` runs five stages:

1. **Recognising.** Each file's first bytes (its "magic number") decide its type: PNG, JPEG, PDF,
   DOCX, EML, ZIP, plain text, HTML. Executables (Windows `MZ`, Linux ELF) are flagged and never
   opened. Text that is only a link is treated as a link.
2. **Extracting.** In a separate worker process with a time limit: OCR and QR codes from images;
   text, links, scripts and risky markers from PDFs (scanned pages are rendered and read with OCR,
   page by page); text, links and macros from DOCX; headers, body, links and attachments from EML;
   members of ZIP archives (one level deep). Every file is first scanned by ClamAV if it is
   connected; a file with known malware is not opened at all.
3. **Analysing.** Entities (phones, UPI IDs, emails, domains, wallets) are found, personal details
   are masked, then: the rule layer, the fraud model, the spam model, document and email checks, QR
   payment checks, and link analysis (several links checked in parallel). Items that share a phone
   number or domain are linked (correlation).
4. **Fusing.** All warning signs are combined into a verdict and a risk score (Chapter 5.9).
5. **Reporting.** A summary is written from fixed templates (an optional language model may only
   rephrase it), next steps are chosen by category, and the report is validated against the schema.

## 4.5 Data design

The gateway stores data in MongoDB (or an in-memory store with the same behaviour for development).
User-derived data **expires automatically** using MongoDB TTL indexes on an `expiresAt` field.

| Collection | Holds | Kept for |
|---|---|---|
| scans | Status and progress of each scan | 24 hours |
| reports | The full report (masked text only) | 24 hours |
| cases | Investigation cases with copies of reports | 30 days |
| feedback | "Was this right?" answers, waiting for review | 90 days |
| communityReports | Scams reported by the public, waiting for review | 60 days |
| scamEntries, blacklist | Human-approved scam messages and blocked domains | until removed |
| users, orgs, apiKeys | Accounts, organisations, hashed API keys | until removed |
| auditLogs | Every staff action | 1 year |
| aggregates | Daily counts by verdict and category (no content) | kept |

## 4.6 Main design decisions

| Decision | Reason |
|---|---|
| Asynchronous scans (202 + polling) | OCR and link checks can take seconds; the user sees real progress instead of a frozen page |
| Isolated parse workers | A malicious file cannot crash or take over the main service |
| Masking before storage | Reports never contain full phone numbers, card or Aadhaar numbers |
| Rules + models + external evidence | Each covers the others' blind spots; rules give exact explanations |
| Fixed model-selection rule | Prevents choosing whichever model happens to look best on the test set |
| Report schema in one place | The three programs cannot disagree about the report format |
| Free, open-source stack | The project must cost nothing to build and run |

<<PAGEBREAK>>
