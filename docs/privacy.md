# Privacy and data handling

## Phase 0 (current)
- **Stored:** nothing user-submitted. No submission feature exists yet.
- **Logs:** request method, path (without query string), status code, response time, and a random request ID. No bodies, no query strings, no auth headers.
- **Third parties:** none. No analytics, trackers or cookies.

## Policy for Phase 1 onward (planned, to be enforced in code and tested)
- Uploaded files are deleted immediately after processing, with a scheduled cleanup job as a safety net.
- Scans and reports are stored with a MongoDB TTL index (default 24 h, configurable) and deleted automatically.
- Emails, phone numbers, and card and account numbers are redacted before storage and before any external call.
- Every external transmission (threat-intel lookups, optional LLM explainer) is recorded in the report's `externalTransmissions` list.
- Uploads are never used for training without explicit consent. Feedback goes to human review only.
- History is kept in the browser's localStorage only, with a delete-all control. No accounts.
- Reports can be downloaded as PDF without an account.
