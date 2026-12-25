# 11. Performance and Deployment

## 11.1 Measured speed

All numbers were measured on the development laptop (Intel Core i3-1115G4, 2 cores / 4 threads,
7.7 GB RAM, Windows 11, no GPU) while other programs were running, so a server would be faster.

| Check | Time | Target | Notes |
|---|---|---|---|
| Text message, end to end | about 0.35 s | under 1.5 s | Met |
| Text, 10,000 characters (engine only) | about 0.5 s (median) | under 1.5 s | Met |
| PDF offer letter (engine only) | about 0.2 s (median) | under 4 s | Met |
| Phishing email (engine only) | about 0.3 s (median) | under 4 s | Met |
| Link with live checks | python.org 15.1 s at first, now 4.9 s; github.com 3.8 s; wikipedia.org 3.0 s | under 4 s | Nearly met; depends on the website and the network |
| New screenshot (900 x 520), end to end | first check after start 11 to 12 s; then 5.5, 3.6 and 3.2 s | under 4 s | Met only when warm; reading the text is 2.0 to 3.7 s of it. Early versions took 7 to 36 s |
| Same screenshot again | 7.0 s before, 1.7 s with the result cache | | Met for repeats |
| Fraud model (v5 ensemble of three), one message | about 52 ms on the laptop, 9 ms on the CI machine; word explanation 0.44 s | | Loading the three models takes about 46 s on the laptop, once at start |
| 50 scans at the same time | all 50 succeeded; p50 about 23 s | | One AI process, 4 threads, 2 cores |

## 11.2 What was done to make it faster

- Link checks: the page fetch and the DNS, RDAP and TLS lookups run at the same time; several links
  in one message are checked at once (python.org: 15.1 s to 7.1 s to about 4.9 s).
- Repeat checks: content fingerprint cache for 30 minutes (7.0 s to 1.7 s for a screenshot).
- OCR: small images are enlarged and denoised, large ones are not; dark screenshots are inverted; the
  slow text-angle classifier is skipped (about 17% faster); workers load the OCR model at start-up.
- Website: heavy pages load on demand (first download 1.6 MB to about 530 KB); pages pre-load on
  hover; the report is passed straight from the scan page (no second request); status checks every
  0.4 s; data stays fresh for 30 s.
- Gateway: JSON responses are compressed with Brotli or gzip (a report shrank from 12.8 KB to 3.9 KB).

## 11.3 Remaining bottlenecks

1. **OCR on CPU** is still the heaviest step: large photos and multi-page scans take longer than
   the sample screenshot. Tesseract in the Docker image has not been measured yet.
2. **Live network lookups** depend on outside servers; caching helps only for repeated domains.
3. **One AI process** handles scans with four threads; more instances can be added behind the gateway.

**Several gateway instances.** Rate limits are counted in each process by default. With `REDIS_URL`
set, every limiter (fair use, polling, scans, login, developer keys) keeps its counters in Redis
through one atomic script (increment, and set the expiry on the first hit), so all instances enforce
one limit per client. If Redis is unreachable the gateway keeps serving (fail-open, logged) rather
than refusing every user. CI runs the shared-limit test against a real Redis 7 server. Jobs in the
AI service are still kept in its own memory, so several AI-service instances would need sticky
routing; that is not built.

## 11.4 Deployment plan (free tiers)

| Part | Where | How |
|---|---|---|
| Frontend | Vercel or Cloudflare Pages | Static build of `frontend/` with `VITE_API_BASE_URL` set to the gateway |
| Gateway | Render (Docker, free) | `render.yaml` service `detecto-gateway` |
| AI service | Render (Docker, free) | `render.yaml` service `detecto-ai`; the image installs Tesseract, trains the spam model, and downloads the fraud model (or trains the baseline) |
| Database | MongoDB Atlas M0 | `MONGODB_URI` on the gateway |
| Antivirus (optional) | Any host with about 1.5 GB RAM | `clamav/clamav` image; set `DETECTO_CLAMAV_HOST` |

Steps: create the free accounts; deploy the Render blueprint and set the secrets (the same internal
token on both services, the database URI, the allowed frontend origin, the first admin account);
deploy the frontend; open the site and check that the header says all systems are operational.

Locally, everything can run with `docker compose up --build`, and the antivirus is added with
`--profile antivirus`.

## 11.5 Free-tier behaviour

Free servers sleep when idle and wake slowly; the website shows real progress and the gateway retries
status checks. The AI service on a 512 MB server may need a single parse worker. ClamAV needs more
memory than the free plan offers, so it is optional, and reports say when files were not scanned.

<<PAGEBREAK>>
