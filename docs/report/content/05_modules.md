# 5. Detection Modules

Every module produces **signals**. A signal has a title, a reason a person can read, a source, a
strength (how much it should raise concern), a confidence, a severity, a kind (`rule_match`,
`model_inference` or `verified_external`), and the scam categories it points to. Findings and
evidence in the report are built directly from signals, so every sentence in a report traces back to
a real check.

## 5.1 Content recognition

File: `app/recognition/sniff.py`. The type of a file is decided by its first bytes, never by its
name. A Windows program renamed `invoice.pdf` still starts with `MZ` and is rejected by the gateway
(HTTP 415) and flagged by the AI service. The gateway also inspects ZIP files before accepting them:
at most 500 entries, 50 MB when expanded, a compression ratio of at most 100:1, and no archives
inside archives (to stop "zip bombs").

## 5.2 Personal-data masking (redaction)

File: `app/security/redaction.py`. Before anything is stored or sent outside, Detecto masks: the
user part of email addresses (the domain is kept as evidence), phone numbers (last two digits kept),
card numbers that pass the Luhn check, bank account numbers, Aadhaar and PAN numbers, and the number
part of phone-based UPI IDs. Links and domains are kept because they are the main evidence. The fraud
model is trained on masked text, so it sees exactly what it will see in real use.

## 5.3 Rule layer

File: `app/modules/rules.py`, version **{{RULE_VERSION}}**, **{{RULE_COUNT}} rules**. Each rule has a weight (a
documented, hand-set strength, not a learned value), categories and a severity. Some examples:

| Rule | What it catches |
|---|---|
| credential_request | "share / send / enter ... OTP, PIN, CVV, password" (ignored after "never" or "do not") |
| upi_pin_receive | UPI PIN asked for to *receive* money or a refund (critical) |
| kyc_update, account_threat | KYC / PAN / Aadhaar "update" requests and "account will be blocked" threats |
| job_fee, task_scam | Fees for jobs, training or kits; paid likes, reviews and prepaid tasks |
| authority_threat | Police, CBI, customs, court threats and "digital arrest" |
| advance_fee, prize | Processing or release fees; lottery and "you have been selected" claims |
| payment_redirection, gift_cards | Changed bank details; requests to buy gift cards |
| courier_contraband | "Your parcel contains drugs / fake passports" (India) |
| apk_install | "Download the .apk" or "install the app from this link" (India) |
| challan_fastag | Unpaid e-challan and FASTag KYC messages (India) |
| sim_swap | "Upgrade your SIM to 5G", eSIM requests (India) |
| wrong_transfer | "I sent money to you by mistake, please return it" (India) |
| sextortion | Threats to leak private videos or morphed photos (India) |
| money_mule | "Rent your bank account / UPI ID / SIM for commission" (India) |
| inheritance_lure, army_seller_hinglish | "My late husband left 4 million dollars"; army seller asking for a gate-pass fee |
| family_emergency | "Mum, I lost my phone, send money to this number" |
| fake_debit_alert | Fake "money debited, call this number" alerts |
| govt_subsidy_lure | Fake government scheme or subsidy payments (India) |
| loan_harassment | Loan-app threats and harassment (India) |
| crypto_recovery, telegram_channel_lure | "We recover lost crypto"; paid-tips Telegram channels |
| hinglish_threat, hinglish_otp | "account band ho jayega", "OTP bata dijiye" (India) |

Before matching, the text is **de-obfuscated**: invisible zero-width characters are removed and
spaced-out keywords ("O.T.P", "K Y C") are joined, and this trick itself becomes a warning sign.
Negations, including Hinglish ones ("mat batao", "kabhi", "nahi"), switch off the OTP rules so that
genuine bank warnings are not flagged. Other text checks: a known brand name paired with a free
webmail address (for example "HDFC Support" at gmail.com), and "shouting" style (many exclamation
marks or capitals), which is only a weak sign.

## 5.4 Machine-learning text models

Two models read the message wording (full details in Chapter 6):

- **Fraud model** (an ensemble of TF-IDF + logistic regression, a fine-tuned DistilBERT and a
  fine-tuned multilingual MiniLM, averaged on calibrated log-odds; label:
  fraud vs. everything else; adverts are *not* fraud). It gives the
  calibrated **fraud probability** for short messages and a warning signal when the probability is
  0.5 or more, and highlights the phrases that influenced it most.
- **Spam model** (label: spam vs. ham, trained on the UCI SMS Spam Collection). Honest advertising is
  spam-like, so when the fraud model is present the spam model only adds a weak "looks like a bulk
  message" hint. Its exact word contributions are still shown as highlights.

Four specialised models support them: a **link model**, an **email model**, a **job-advert model** and a
**scam-type model** (Section 6.11). Each adds one warning signal or category votes; none can decide a
verdict alone, and everything still works if a model is missing.

## 5.5 Link (URL) analysis

File: `app/modules/url.py` and `url_features.py`. For each link (up to 10 per input, several at once):

1. **Lexical checks** without any network access: look-alikes of {{BRAND_COUNT}} brands (character swaps such as
   `paypa1`, brand plus other words such as `sbi-kyc-update`, edit distance), raw IP addresses,
   punycode and non-Latin letters, the `@` trick, URL shorteners, abused top-level domains, sensitive
   words in the path, very deep subdomains, missing HTTPS, brand names in the path and dangerous file
   extensions in the link.
2. **Threat intelligence and blacklist** (Section 5.7).
3. **Safe fetch** of the page through the SSRF guard (Section 8.2): every redirect is re-checked; the
   final page is checked for password fields on a domain that does not match the brand in the title,
   forms that send data to another domain, and sensitive fields (card, CVV, Aadhaar, OTP).
4. **Site icon (favicon) checks**: whether the page loads its icon straight from an official brand
   domain (hotlinking), and whether its own icon is a perceptual-hash match for a brand's icon
   (reference hashes for {{ICON_BRANDS}} of the {{BRAND_COUNT}} brands, built from their official sites).
5. **Logo checks** (visual brand impersonation without opening the page in a browser): images on the
   page that look like logos (by file name, alt text or tag) are examined. A logo loaded straight from
   an official brand domain, or a logo named after a brand on a page that asks for a password, is
   flagged; up to two small same-site logo images are fetched through the SSRF guard (300 KB cap) and
   compared with the brand icon hashes. Images on third-party hosts are never fetched. The page is
   never rendered: rendering would run the page's own scripts, which Detecto never does with untrusted
   content.
6. **Domain intelligence**, run at the same time as the page fetch: DNS (address, mail servers,
   SPF, DMARC), RDAP registration date and registrar, hosting network, and the TLS certificate. A
   domain younger than 30 days is a *weak* signal only. Results are cached for six hours.

## 5.6 Documents, email, images and QR codes

Before any text reaches the rules or the fraud model it is **normalised** (`normalise.py`): disguises
such as "0TP", "K.Y.C", look-alike Cyrillic letters, invisible characters, emoji inside words and
full-width letters are undone (Section 6.15).

**WhatsApp chat exports** (`chat.py`). A text file in WhatsApp's "Export chat" format (Android or
iPhone) is recognised automatically. Every message (up to 500) is scored on its own by the rules and,
for messages of 4 to 120 words, by the calibrated fraud model, and tagged with the steps of a slow
scam: building trust, an "opportunity", a request for money or codes, and pressure. If the steps
appear in the order trust, opportunity, payment request, a "known scam script" finding is raised; the
first risky message and who asked for money are reported. Sender names are replaced by "Person A",
"Person B"... and the text is already masked.

| Input | What is checked (file) |
|---|---|
| PDF | Text and links; JavaScript, launch and submit-form actions; embedded files; YARA rules; scanned pages rendered and read with OCR up to a page and time budget (`document.py`, `extractors.py`) |
| Word (DOCX/DOCM) | Text and links; macros (`vbaProject.bin`); remote templates; embedded objects (`document.py`) |
| Email (EML) | SPF/DKIM/DMARC results from `Authentication-Results`; Reply-To and Return-Path mismatch; display name that claims a brand from another domain; link text that shows one domain but points to another; corporate roles sent from webmail; attachments analysed as their own inputs (`email_analyzer.py`) |
| Images | OCR text goes through all text checks; payment-screenshot claims; image-editor metadata. No deepfake or pixel forensics (`image.py`, `ocr.py`) |
| QR codes | UPI payment requests (`upi://pay`) with payee and amount explained; links inside QR codes go through link analysis (`qr.py`) |
| ZIP | Members analysed one level deep; risky file types (exe, scr, js, apk...) flagged |

## 5.7 Threat-intelligence feeds

File: `app/modules/threat_intel.py`. Feeds are **downloaded in bulk and matched on the server**, so
a user's link is never sent to the feed provider.

| Feed | Licence | How a match is treated |
|---|---|---|
| OpenPhish community feed | Free, non-commercial | Exact link match: very strong evidence, risk at least 85 |
| Phishing.Database active domains (393,234 domains on 13 December 2026) | MIT | Domain match: strong hint, risk at least 65; stored as 8-byte hashes (3.2 MB) |
| URLhaus (abuse.ch) | CC0, free key needed | Off until a free abuse.ch key is set |
| Detecto blacklist | Two-person human review | Risk at least 80 |
| Google Safe Browsing, VirusTotal, Spamhaus DBL | Need keys | Optional; every use is listed in the report |

Community lists can contain mistakes, so a match on an official brand domain or a shared hosting
platform (github.io, blogspot.com, vercel.app...) is ignored.

## 5.8 Antivirus (ClamAV)

File: `app/modules/antivirus.py`. Every uploaded file (and every file inside a ZIP or email) is
streamed to a ClamAV daemon with the `INSTREAM` command, in 64 KB chunks, with nothing written to
disk. A match is critical, verified evidence (risk at least 95) and the file is not opened by any
parser. If no engine is connected, or a scan fails, the report says so; it never treats a failed scan
as clean. CI tests this against a real ClamAV container using the EICAR test file.

## 5.9 Correlation and fusion

**Correlation** (`pipeline.py`): when the same phone number, UPI ID, domain, email or wallet appears in
several inputs, the items are linked. Compound patterns are also detected, for example a brand
impersonation plus a look-alike link plus a credential request ("compound brand-phishing chain"), or
urgent payment pressure plus a suspicious destination or secrecy.

**Fusion** (`app/fusion/engine.py`, version fusion-1.0.0):

1. Signals are grouped by finding. Each group counts once, with its strongest signal's effective
   strength e = strength x confidence.
2. Groups combine by noisy-OR: risk = 100 x (1 - product of (1 - e)).
3. Hard evidence sets a floor: antivirus match 95, phishing feed or Google Safe Browsing 85,
   Detecto blacklist 80, VirusTotal (3+ engines) or Spamhaus 70, community domain list 65.
4. The risk is put into a band: 0-19 low, 20-39 limited, 40-59 moderate, 60-79 high, 80-100 critical.
5. The verdict is **inconclusive** (with no risk score) when nothing could be analysed, or when too
   little readable content was found to say anything.

![Figure 5.1 A worked example of fusion](fusion)

**The four quantities** are always shown separately:

| Quantity | Meaning | Source |
|---|---|---|
| Risk score (0-100) | How serious the combined evidence is. **Not a probability.** | Fusion |
| Model confidence (0-1) | How sure the text model is of its own answer, either way | Text models |
| Fraud probability (0-1) | Calibrated chance that a short message is fraud, from its wording only | Fraud model |
| External evidence strength | none / weak / moderate / strong independent evidence | Feeds, antivirus, RDAP, blacklist |

A risk score of 90 does **not** mean a 90% chance of fraud. A message with a low fraud probability
can still be critical because, for example, its link is on a phishing list. Keeping these separate is
what makes the report honest.

## 5.10 Report writing and next steps

The executive summary is built from fixed templates (`app/fusion/actions.py`), so it can only say
what the findings support. An optional language model can rephrase it, but its output is checked and
the template is used if anything new appears. Recommended actions depend on the category (for
example "never share an OTP", "do not pay, save evidence" for sextortion, "never rent your account"
for money mules), and money-related categories always include the 1930 helpline and
cybercrime.gov.in.

## 5.11 Speed features in the pipeline

- **Result cache**: an identical submission within 30 minutes reuses the earlier report (only a
  SHA-256 fingerprint is kept, never the content), and the report says it was reused.
- **Parallel work**: several files are extracted at once; several links are checked at once; DNS,
  RDAP and TLS lookups run in parallel and overlap with the page fetch.
- **Warm workers**: parse workers load the OCR model at start-up, so the first scan is not slow.

<<PAGEBREAK>>
