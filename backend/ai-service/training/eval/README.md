# Indian message evaluation set

`india_messages.csv` is used ONLY for testing. No model is trained, tuned or calibrated on it.

- **Source**: a random sample (seed 2026) of 380 messages, after near-duplicate removal, from
  [carnageiron/scam-ham-india](https://huggingface.co/datasets/carnageiron/scam-ham-india)
  (Apache-2.0). That dataset mixes real Indian SMS with augmented (synthetic) scam examples.
- **Why it was relabelled**: the source label `spam` mixes honest advertising with scams. Each
  message was labelled again by reading it, with this rule:
  - `1` (fraud): tries to deceive the reader into giving money, a code, credentials or identity data
    (fake prize, fake KYC, fee for a job, "share the OTP", fake wallet credit with a strange link).
  - `0` (not fraud): chats, genuine service notices, official advice and honest advertising.
  - excluded: unclear without more context (loan lead-generation, rummy ads, chat that looks like a
    stock-tip group). They were removed, not guessed.
- **Who labelled it**: one AI-assisted pass. It has **not** been checked by a second person, so
  inter-annotator agreement is unknown. Review the file before quoting it as ground truth.
- `kind`: `scam_organic` = looks like a real scam SMS; `scam_template` = looks like an augmented
  template; `advert_or_notice`; `chat`. Most scam rows are templates, so recall here is optimistic.
- Full mobile numbers were replaced with 9000000000.
