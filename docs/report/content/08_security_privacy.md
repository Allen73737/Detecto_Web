# 8. Security and Privacy

Detecto receives content that may be hostile on purpose: malicious files, links to internal servers,
huge archives. Security is therefore part of the design, not an add-on.

## 8.1 Handling untrusted files

| Threat | Protection |
|---|---|
| A renamed program (`invoice.pdf` that is really an .exe) | Type decided by magic bytes; executables rejected by the gateway (HTTP 415) |
| Zip bomb (tiny file that expands to gigabytes) | ZIP directory checked before acceptance: at most 500 entries, 50 MB expanded, 100:1 ratio, no nested archives |
| A file that crashes or hangs a parser | Parsing runs in separate worker processes with a 45-second limit (the pool is killed and restarted) and a 1.5 GB memory limit on Linux |
| Image bombs | Pillow pixel limit of 40 million pixels; PDF page limits |
| Known malware | ClamAV scan before parsing; infected files are never opened |
| Macros and scripts | Detected and reported, never run |

## 8.2 Server-Side Request Forgery (SSRF)

Links submitted by users are fetched only through `app/security/ssrf_guard.py` and `safe_fetch.py`:

- only `http` and `https`, standard ports, no user names or passwords in the link;
- blocked: private, loopback, link-local, carrier-grade NAT, reserved and multicast addresses, cloud
  metadata addresses, IPv4-mapped IPv6, NAT64 and numeric tricks such as `http://2130706433/`;
- **every redirect is checked again**, and the connection goes to the exact IP address that was
  checked, which defeats DNS rebinding;
- limits on time, size and number of redirects; no cookies; no JavaScript.

The gateway applies the same protection to developers' webhook addresses. These cases are covered by
automated tests (more than 20 blocked-address cases, redirect and rebinding tests).

## 8.3 Access control

| Control | Detail |
|---|---|
| Internal API | The AI service requires a secret `X-Internal-Token`, compared in constant time, and has no public port in Docker Compose |
| Passwords | Hashed with bcrypt (12 rounds) |
| Sessions | Signed JWT (HS256, 8 hours); the user is checked again on each request so disabling works at once |
| Roles | user < analyst < admin; admins cannot remove their own admin rights |
| API keys | Shown once, stored only as a SHA-256 hash, with scopes and revocation |
| Blacklist | Two different staff members must approve an entry |
| Audit | Every staff action is logged and kept for one year |

## 8.4 Abuse protection and HTTP hardening

Rate limits per IP (120 requests/minute overall, 15 scans/minute, 600 status checks/minute, 20 logins
per 15 minutes) and per API key; Helmet security headers; a strict CORS allow-list; a 200 KB limit on
JSON bodies; request IDs on every response; errors in one standard shape without stack traces.

## 8.5 Model and supply-chain safety

Model files saved with joblib are Python pickles, which can run code when loaded. Detecto loads a
model file only if its SHA-256 checksum matches the value recorded when it was trained. Downloaded
model bundles are also pinned by checksum, and archive members are checked before extraction.
Dependencies are audited with `npm audit` and `pip-audit` in CI.

## 8.6 Privacy

| Data | Where | Kept for |
|---|---|---|
| Uploaded files | Gateway temporary folder, random names | Deleted when the scan ends (sweep after 15 minutes) |
| Reports | Database, personal details masked | 24 hours |
| Investigation cases | Database | 30 days |
| Repeat-check cache | AI service memory: a SHA-256 fingerprint plus the masked report | 30 minutes |
| History | The user's own browser | Until the user deletes it |
| Logs | Server output | Method, path, status and timing only; never content or query strings |

- **Masking** happens before storage and before any outside call (Section 5.2).
- **Threat feeds are downloaded**, so users' links are not sent to feed providers.
- **Every outside call** (the website being checked, DNS, rdap.org, optional reputation services) is
  listed in the report's "External calls" section.
- **No training on users' data without review**: feedback and community reports go to human review
  queues first.

## 8.7 Ethics and responsible design

- Detecto gives an opinion about content, not about people. Reports say so: "Detecto does not
  determine whether any person or organisation committed fraud."
- It never claims safety without evidence and is honest about uncertainty.
- It avoids features that are easy to misuse or hard to do reliably (deepfake detection, voice
  analysis, phishing simulators).
- Data sources are credited according to their licences.

<<PAGEBREAK>>
