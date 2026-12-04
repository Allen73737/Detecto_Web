# Privacy and data handling

| Data | Where | Retention | Notes |
|---|---|---|---|
| Uploaded files | Gateway temp dir, random names | Deleted when the scan ends (success or failure); orphans swept after 15 min | Tested |
| Scan + report | MongoDB (TTL index) or in-memory | 24 h (`RETENTION_HOURS`) | Extracted text stored **after PII redaction** |
| Result cache | AI service memory only | 30 min (`DETECTO_RESULT_CACHE_TTL_S`, 0 = off), max 500 entries | A SHA-256 fingerprint of the submitted content plus the finished (redacted) report, so an identical re-submission is answered instantly; the content itself is not kept. Inconclusive results are never cached |
| Investigation cases | MongoDB | 30 days (`CASE_RETENTION_DAYS`) | Snapshots of attached reports |
| Feedback | MongoDB | 90 days | Comment redacted; human review only |
| Community reports | MongoDB | 60 days | Enter the scam DB only after review |
| Scam database, blacklist | MongoDB | Until removed by staff | Human-approved only |
| Audit log | MongoDB | 1 year | Staff actions |
| Daily aggregates | MongoDB | Kept | Counts of verdicts/categories/input kinds — no content |
| History | User's browser (localStorage) | Until the user deletes it | Never sent to the server |
| Logs | stdout | Host's log retention | No content, no query strings |

## Redaction (before storage and before any external call)
Email local parts (domain kept), phone numbers (last 2 digits kept), Luhn-valid card numbers, bank
account numbers, Aadhaar, PAN, and the phone part of UPI IDs. URLs and domains are kept because they
are the evidence.

## External transmissions
Each report lists exactly what was sent where. Possible recipients:
- the submitted website itself (one GET of the page and, when needed, one of its own icon, without cookies or JavaScript, when live checks are on);
- the DNS resolver and rdap.org (domain names; IP for hosting network);
- optional, only with operator keys: Google Safe Browsing, VirusTotal, Spamhaus DBL (via DNS);
- optional LLM explainer: redacted findings only (off by default).

Threat feeds (OpenPhish, URLhaus) are downloaded in bulk, so submitted URLs are never sent to them.

## Training and consent
Uploads are never used for training. Feedback can become a candidate dataset only after human review
and a manual retraining run.

## Deletion
Users can delete their history locally and delete reports created by their session. Admins can purge
expired data or a specific report in the Privacy center.
