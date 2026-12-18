# Abstract

Online fraud in India mostly arrives as ordinary-looking messages: an SMS saying your KYC has
expired, a WhatsApp job offer that asks for a "registration fee", a QR code that takes money instead
of paying it, a PDF offer letter, or a link to a page that looks exactly like your bank. Most people
have no quick, trustworthy way to check such content before they act on it.

**Detecto** ("Check Before You Trust") is a free, open-source web system that checks this content.
A user pastes a message or link, or uploads a screenshot, QR code, PDF, Word file, saved email or
ZIP archive. Detecto works out what the content is by itself, reads it (including text inside images
with OCR), runs many independent checks, combines the evidence, and returns an **explained report**:
a verdict, the reasons, the exact evidence behind each reason, what to do next, and an honest list of
what could not be checked.

The checks include {{RULE_COUNT}} hand-written scam rules (many of them for Indian scams such as fake KYC,
"digital arrest", courier-contraband calls and Hinglish OTP requests), two machine-learning text
models, link analysis (look-alike domains, redirects, the page itself, domain age, TLS, site icons),
threat-intelligence feeds, email authentication results, document risks (macros, scripts), QR
payment requests, and ClamAV antivirus scanning. A key design rule is honesty: four different
numbers (risk score, model confidence, fraud probability, external evidence strength) are always
kept separate, unreadable content is reported as "inconclusive" and never as "safe", and every
number in this report was measured, not estimated.

The fraud model is trained on real SMS with fraud labels (CC BY 4.0) plus Indian examples, using
splits that keep near-duplicate messages together, and it is calibrated so that its probability
means something. Three fine-tuned transformers (DistilBERT, multilingual DistilBERT and multilingual
MiniLM) were trained and compared with a simpler model under a rule fixed in advance; the shipped
model is an ensemble of three of them. In version 5, 2,500 real reported scam SMS were added, and on an
independent set of real reported scams the share caught rose from 62% to about 90%.

The system has three parts that talk only over HTTP: a React website, a Node.js gateway, and a
Python analysis service. It also offers investigation cases, a complaint draft for
cybercrime.gov.in, a "warn your family" message, an installable app with "Share to Detecto", a
browser extension, a developer API with SDKs, and an admin console. It is covered by
{{TEST_TOTAL}} automated tests that run on every change.

<<PAGEBREAK>>

# How to read this report

This report is written so that someone who did not build Detecto can understand all of it.

- **Chapters 1 to 3** explain the problem, the ideas behind the solution, and what the system must do.
- **Chapters 4 to 7** explain how Detecto is built: architecture, each detection module, the
  machine-learning work, and the website features.
- **Chapters 8 to 11** cover security, privacy, implementation, testing, speed and deployment.
- **Chapter 12** lists exactly what is finished and what is still to do.
- **Chapter 13** is a viva preparation chapter: likely questions with short answers.
- **Chapter 14** has a glossary of every technical term, the references, and appendices with
  commands and settings.

Words in `this style` are names from the code (files, settings, functions). A short explanation
of every technical word is in the glossary.

> This report is generated from the project repository by `docs/report/build_report.py`. Tables of
> results are filled in automatically from the measured result files, so they always match the code.
> Generated on {{DATE}} from commit {{COMMIT}}.

# Acknowledgement

[To be written by the student: thanks to the project guide, the head of department, the college and
anyone who helped. Fill in before submission.]

<<PAGEBREAK>>

# Contents

<<TOC>>

<<PAGEBREAK>>
