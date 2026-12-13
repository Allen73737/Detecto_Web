# 6. Machine Learning

Detecto has two text models. This chapter explains the data, how the models were trained and
chosen, the measured results, and what those results do and do not mean.

## 6.1 Why two models?

The first model was trained on the UCI SMS Spam Collection, whose label is **spam vs. ham** (ham =
normal messages). But much spam is honest advertising ("Diwali sale, 50% off"), which is not fraud.
A spam model therefore cannot give a *fraud* probability. So a second model was built with a real
**fraud** label. The spam model is kept for its exact word-level explanations.

## 6.2 The spam model

- **Data**: UCI SMS Spam Collection (Almeida and Hidalgo, 2011, CC BY 4.0): 5,574 messages, 5,159
  after removing exact duplicates (642 spam, 4,517 ham).
- **Split**: stratified 70 / 15 / 15 (train 3,611, validation 774, test 774), seed 42.
- **Features**: TF-IDF of words and word pairs, sublinear term frequency.
- **Candidates and selection**: five models compared on the validation split by PR-AUC, with a rule
  fixed in advance: prefer a linear model if it is within 0.01 of the best (for exact explanations).

{{SPAM_CANDIDATES}}

![Figure 6.1 Spam model candidates on the validation split](spam_models)

Logistic regression won and was calibrated with Platt scaling. Results on the untouched test split:

{{SPAM_TEST}}

## 6.3 Finding data for the fraud model

Many public datasets were examined by reading their actual rows, not only their descriptions:

| Dataset | Decision | Reason |
|---|---|---|
| SMS Phishing Dataset (Mishra and Soni, 2022, Mendeley, CC BY 4.0) | **Used** | 5,971 real SMS with three labels: ham, spam and **smishing** (fraud) |
| Indian Scam SMS, synthetic and audited (Hugging Face, CC BY 4.0) | **Used** | 1,580 Indian scams and genuine look-alikes in English, Hindi, Hinglish and code-mixed styles, written by language models and then audited for label noise |
| Scam/Spam India dataset (Hugging Face, Apache-2.0) | **Partly used** | Its "spam" label mixes honest adverts with scams. 165 adverts from four brands were added to training as "not fraud"; a separate sample was relabelled by hand for testing only |
| Indian cyber-scam phone-call dataset (10,000 rows) | Rejected | Only 743 distinct messages: templates repeated, which would give falsely perfect scores |
| ScamShield dataset (86,000 rows) | Rejected | Labels ordinary telemarketing as "scam" |

The two CC BY 4.0 datasets are stored in the repository (`training/datasets/`) with credit, so
training can be repeated exactly even if a website changes.

## 6.4 Preparing the fraud data

File: `training/fraud_data.py`.

1. **Label**: smishing and scam = 1 (fraud); ham, advertising spam and genuine look-alikes = 0.
2. **Clean**: normalise spaces and apply Detecto's own masking (phone numbers become `••••••••10`),
   so training text looks exactly like the text the service sees.
3. **Remove duplicates**, and drop any message that appears with both labels (contradictions).
4. **Group near-duplicates**: messages are compared using character 4-gram TF-IDF; any pair with
   cosine similarity of 0.75 or more is linked, and linked messages form one group.
5. **Split by group** 70 / 15 / 15, balanced within each source and label, seed 42. Very large
   template families stay in training so one family cannot dominate a test score.

{{FRAUD_DATA}}

## 6.5 A separate Indian test set

`training/eval/india_messages.csv` was made for **testing only**: 380 random messages from the
Scam/Spam India dataset, read one by one and labelled with a written rule (fraud = tries to deceive
the reader into giving money, a code, credentials or identity data; honest adverts and notices are
not fraud). 52 unclear messages (loan lead-generation, rummy adverts, possible stock-tip groups) were
removed rather than guessed, leaving 328 messages (51 fraud). Adverts are marked as coming from a
brand **seen in training** (Airtel, Vi, Shoppers Stop, Lenskart) or **never seen**, so the test shows
whether the model really generalises. This set was labelled once, with AI assistance, and has not
been checked by a second person; that limitation is stated wherever it is used.

## 6.6 Fraud model candidates

![Figure 6.2 How the fraud model was built and chosen](ml_flow)

| Candidate | Description |
|---|---|
| Baseline | TF-IDF of words and word pairs plus character 3-5 grams, then logistic regression (C = 10) |
| DistilBERT (English) | `distilbert-base-uncased`, fine-tuned 3 epochs, AdamW, learning rate 3e-5, batch 16, up to 128 tokens; best epoch kept by validation PR-AUC; exported to ONNX and quantised to 8-bit integers |
| DistilBERT (multilingual) | `distilbert-base-multilingual-cased`, same settings; can read Devanagari script |
| Ensemble | The average of the baseline's and the best transformer's calibrated log-odds, with equal weights fixed in advance |

All transformer numbers are measured on the **quantised ONNX file that ships**, not on the original
model. Every candidate is calibrated with Platt scaling on the validation split.

**Selection rule (fixed before training):** the candidate with the highest validation PR-AUC is
chosen. The test split and the Indian set are only looked at after the choice.

**Chosen model: {{FRAUD_CHOSEN}}.**

## 6.7 Results

Validation split (used for the choice):

{{FRAUD_VALIDATION}}

Test split (held out, looked at once):

{{FRAUD_TEST}}

Separate Indian test set (never used for training or tuning):

{{FRAUD_INDIA}}

![Figure 6.3 F1 score of each candidate on each test set](fraud_models)

False alarms and catches on the Indian test set, by kind of message:

{{FRAUD_FALSE_ALARMS}}

Size and speed:

{{FRAUD_COST}}

![Figure 6.4 Calibration of the shipped fraud model on the test split](calibration)

## 6.8 What the results mean

- **Bigger is not automatically better.** With about 5,000 training messages, neither DistilBERT
  model beat the simple TF-IDF model on its own. Character n-grams already capture the strongest
  scam cues (OTP, KYC, fee, links), and a transformer needs more data to add much more.
- **Together they are slightly better.** The two models make different mistakes, so averaging them
  gave the best PR-AUC and F1 on validation and the best PR-AUC on the held-out test split. That is
  why the rule chose the ensemble. The gain is small (under 0.01), so it should not be oversold.
- **On the Indian test set the simple model alone did slightly better** than the ensemble (fewer
  false alarms on adverts from unseen brands). The choice was **not** changed after seeing this:
  picking a model by its test result would make the test result meaningless. It is a clear pointer
  for future work (more real Indian data for the transformer).
- **Fixing the data mattered more than changing the model.** At first the TF-IDF model wrongly
  flagged 42 of the 178 Indian adverts (24%). After training on masked text and adding adverts from
  four Indian brands it flagged 7 of 178 (4%), and 6 of 80 (8%) for brands it had never seen. The
  shipped ensemble flags 12 of 178 (7%), and 10 of 80 (13%) for unseen brands.
- **Calibration is good on similar data** (low Brier score and ECE on the test split) and worse on
  the Indian set, because that data is different. This is why the fraud probability is shown only
  for short messages and is described in the report as an estimate from wording alone.
- **The Indian set is small and mostly template-style scams**, so its numbers have wide uncertainty.
  Of only seven organic-looking scams in it, few were caught by any model; the rule layer and link
  checks exist precisely to cover such cases.
- **Training was reproducible and free**: the transformers were trained on GitHub Actions runners by
  the workflow `train-fraud-model.yml`; the trained files are published as a GitHub release with
  SHA-256 checksums, and the service refuses a file whose checksum does not match.

## 6.9 How the fraud model is used in a scan

File: `app/modules/fraud_model.py`.

- Messages of 4 to 120 words in Latin or Devanagari script get a **fraud probability**.
- Longer text (documents) is split into windows of 70 words (at most 12); the model is used only as
  a hint (threshold 0.8) and no probability is shown, because the model was not calibrated on
  documents.
- When the probability is 0.5 or more, a warning signal is added with strength
  min(0.6, (p - 0.5) x 1.2), so the model alone cannot push a message beyond "moderate".
- **Occlusion explanations**: the message is split into up to 24 phrases; each is removed in turn
  and the drop in fraud log-odds is measured. The phrases with the largest drop are highlighted.

## 6.10 Limitations of the models

- English SMS from about 2011 to 2012 (UK, Singapore and India) plus synthetic Indian data; real
  recent Indian scams, WhatsApp chats and regional languages are under-represented.
- The Indian test set was labelled by one AI-assisted pass and is small.
- The 8-bit transformer rounds numbers slightly differently on different processors. On the
  development laptop the shipped model caught 34 of 51 Indian scams with 14 false alarms; on the
  GitHub machine it caught 35 with 12. Differences of one or two messages are therefore noise.
- The fraud probability describes the wording of the message, not its links or files; those are
  judged by other modules and appear in the risk score.
- Nothing is learned automatically from users. Feedback is reviewed by a person and exported for a
  deliberate retraining.

<<PAGEBREAK>>
