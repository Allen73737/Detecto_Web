# 1. Introduction

## 1.1 The problem

Scams today rarely look like obvious spam. They copy the exact style of banks, courier companies,
government departments and employers. Common examples in India are:

- "Your KYC is pending, your account will be blocked today, share the OTP." (banking fraud)
- "You are selected for a work-from-home job. Pay Rs 999 registration fee." (job fraud)
- "Like YouTube videos and earn Rs 150 per task." (task scam, which later asks for deposits)
- "Enter your UPI PIN to receive the refund." (a UPI PIN is only ever needed to *send* money)
- "This is CBI. A parcel in your name contains drugs. You are under digital arrest." (impersonation)
- a fake bank login page, a QR code that requests money, a PDF "offer letter" asking for a fee.

People receive these on SMS, WhatsApp, email and social media. The message alone often looks
believable, and a victim has seconds to decide. Spam filters in phones catch some bulk spam, but
they do not explain their decision, and they do not help with screenshots, PDFs, QR codes or links
that someone has forwarded.

## 1.2 Why existing options are not enough

| Option | Limitation |
|---|---|
| Asking friends or family | Slow; they often cannot tell either |
| Phone spam filters | Only SMS; a yes/no label with no reasons; do not read images or documents |
| Link scanners (for example VirusTotal) | Only links or files; technical output; no advice on what to do |
| Searching the web | Time-consuming; results are mixed and often outdated |
| Reporting portals (cybercrime.gov.in, 1930) | For after the loss; do not check content before you act |

## 1.3 The idea behind Detecto

Detecto is a single place where a person can put **any** suspicious content and get an answer
they can understand and trust. Three principles guide every part of it:

1. **Explain, do not just label.** Every finding shows the exact evidence: the matched words, the
   look-alike domain, the email header, the feed listing.
2. **Be honest about uncertainty.** If something could not be read or checked, the report says so.
   "Low risk" is never presented as "safe".
3. **Combine many independent checks.** A scam can fool one check, but it rarely fools rules,
   models, link analysis, threat feeds and document checks all at once.

## 1.4 Objectives

1. Accept text, links, screenshots, QR codes, PDF, Word, email (.eml) and ZIP files, and recognise
   the type from the content itself (not from the file name).
2. Detect scam patterns with transparent rules, including Indian scam types and Hinglish.
3. Train and evaluate machine-learning models honestly, with a calibrated fraud probability.
4. Analyse links safely, without ever letting a submitted link reach internal systems (SSRF).
5. Combine all evidence into a verdict with a risk score, and keep four different numbers separate.
6. Produce a clear report with reasons, evidence, next steps, limitations and a PDF.
7. Protect privacy: mask personal details, delete uploads, expire reports after 24 hours.
8. Offer helpful extras: investigation cases, a cybercrime.gov.in complaint draft, a family warning
   message, an installable app, a browser extension and a developer API.
9. Keep the whole system free to build and run, using open-source software.

## 1.5 Scope

**In scope:** text messages, links, screenshots and photos, QR codes, PDF, Word (.docx), saved emails
(.eml) and ZIP archives; English, Hindi and Hinglish wording; India-focused advice (1930 helpline,
cybercrime.gov.in).

**Out of scope (by decision):** deepfake detection, voice-call analysis, language detection, phishing
simulators and quizzes. These need very different data and skills, and doing them badly would hurt
trust in the rest of the system.

## 1.6 Organisation of the report

Chapter 2 explains the background ideas. Chapter 3 lists requirements. Chapters 4 to 7 describe the
design. Chapters 8 to 11 cover security, implementation, testing and deployment. Chapter 12 gives the
current status and remaining work. Chapter 13 prepares for the viva.

<<PAGEBREAK>>
