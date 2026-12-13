# 10. Testing

## 10.1 Strategy

| Level | What is tested | Tools |
|---|---|---|
| Unit | Single functions: rules, redaction, SSRF checks, fusion maths, favicon hash, cache keys | pytest, Vitest, node:test |
| Integration | A whole scan through the pipeline on every sample type; the gateway API with an in-memory or real MongoDB; the antivirus client against a fake and a real ClamAV | pytest, Supertest, mongodb-memory-server |
| Contract | The three copies of the report format are identical; a real report produced by Python is used as the test fixture for the gateway and frontend | gen_contract.py --check |
| Component | Pages and components render the right things and are accessible | Testing Library |
| End to end | The real AI service and gateway, with real sample files | scripts/e2e-smoke.mjs; Playwright (written) |
| Model evaluation | Held-out test split and the separate Indian set, run once | training scripts |
| Performance | Benchmarks and a 50-scan concurrency test | scripts/benchmark.py, scripts/loadtest.mjs |

## 10.2 Automated test counts

{{TEST_TABLE}}

All of these run automatically on GitHub Actions for every change (`.github/workflows/ci.yml`),
together with linting, formatting, type checking, the contract check and production builds. The
AI-service job starts a real **ClamAV** container so the antivirus test runs against real
signatures. A dependency audit (`npm audit`, `pip-audit`) also runs; it reports problems without
blocking a change.

## 10.3 Examples of important test cases

| Area | Test |
|---|---|
| Honesty | A corrupt image gives "inconclusive" with no risk score, never "low" |
| Honesty | A failed antivirus scan is a limitation, not a clean result |
| Security | `http://169.254.169.254/` (cloud metadata) is never fetched |
| Security | A redirect from a public site to a private address is blocked |
| Security | An `MZ` program named `invoice.pdf` is rejected with 415 |
| Security | A zip bomb is rejected before it is accepted |
| Security | A tampered model file is refused (checksum mismatch) |
| Privacy | A phone number in a scam SMS does not appear unmasked in the stored report |
| Privacy | Uploaded files are deleted after the scan |
| Rules | Each Indian rule fires on a real-style scam and stays quiet on a similar honest message |
| Rules | "OTP kisi ko mat batao" (do not share the OTP) does not trigger the OTP rule |
| Fusion | Two signals of 0.5 give 75; the same finding twice is not counted twice |
| Fraud model | A probability is given for a short message and not for a long document |
| Antivirus | The EICAR test file is detected by real ClamAV and the file is not opened |
| Cache | A repeat submission is answered at once, says it was reused, and has a new report ID |
| Organisations | A teammate can open a shared case; an outsider gets 404 |
| Complaint pack | Masked identifiers are flagged and the amount field is marked "fill in" |
| PWA | Shared content pre-fills the scanner and nothing is sent until the user presses Analyze |

## 10.4 Live end-to-end smoke test

`scripts/e2e-smoke.mjs` sends every sample in `docs/samples/` through the real gateway and AI
service and prints the verdict, risk and time. The last runs gave: scam SMS critical; safe SMS low;
look-alike URL moderate; cloud-metadata URL not fetched (SSRF limitation recorded); scam screenshot
critical; UPI QR code flagged; fake offer-letter PDF critical (training-fee scam); phishing email
critical (DMARC fail, display-name spoof, link mismatch); corrupt image inconclusive; PDF download
valid; disguised executable rejected.

## 10.5 Manual check in a real browser (Chrome, 13 December 2026)

The running site was clicked through in Google Chrome: home page, a scam example scanned to a full
report, the report added to a new investigation case, the complaint draft, the safety, intelligence,
developers, FAQ and share pages, and the home, report and case pages at phone width (390 pixels).
All worked. The check also found mistakes that the automated tests had missed, all now fixed: the
fraud model's words were labelled "towards spam", the home page showed an old rule count, case
titles were cut off on phones, and (found while fixing these) the summary for an infected file
wrongly mentioned a link. A new test now compares the home-page numbers with the code. Not clicked through: PDF download, admin console,
sign-in and file upload (these are covered by automated or smoke tests).

## 10.6 What could not be tested here

- The automated Playwright suite is written but has not been run: it could not launch a browser on
  the development machine.
- Docker images have not been built locally (Docker is not installed on the development machine).
- "Share to Detecto" has not been tried on a real Android phone, and the extension has not been
  loaded into a real browser.

<<PAGEBREAK>>
