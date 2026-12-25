# 6. Machine Learning

Detecto has two general text models (the fraud model is itself an ensemble of three trained models)
and four specialised models (links, emails, job adverts and scam type, Section 6.11). Section 6.13
has a detailed model card for every trained model. This chapter explains the data, how the models were trained and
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
| Scam Shield SMS (rasheq, Hugging Face, CC BY 4.0; from the IMC 2025 smishing study and NCSU) | **Used (v5)** | Only its 10,481 **real** SMS were kept (9,353 scams, 833 adverts, 295 personal); its emails, written, translated and Mendeley-copied rows were left out. At most 2,500 scams go into training; its own test split is kept apart as an independent real test |
| Detecto scam types and honest look-alikes (made for this project) | **Used** | 160 scams in ten types and 100 honest messages on the same topics, written with an AI assistant; invented, not real traffic |
| Indian cyber-scam phone-call dataset (10,000 rows) | Rejected | Only 743 distinct messages: templates repeated, which would give falsely perfect scores |
| sidzzz07 "scamshield-dataset" (86,000 rows; a different dataset from Scam Shield SMS above) | Rejected | Labels ordinary telemarketing as "scam" |

The CC BY 4.0 datasets are stored in the repository (`training/datasets/`) with credit, so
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
| Multilingual MiniLM (added in v5) | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, same settings: 12 thinner layers (384 wide) trained to understand meaning across 50+ languages; added to strengthen, not replace |
| Ensemble | The average of the baseline's and the best transformer's calibrated log-odds, with equal weights fixed in advance |
| Ensemble of three (added in v5) | The average of the baseline and the **two** best transformers, again with equal fixed weights |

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

Independent **real** reported SMS (Scam Shield's own test split; messages that were near-copies of
any training message were removed first, leaving 972: 867 scams, 77 adverts, 28 personal):

{{FRAUD_REAL}}

**Before and after (v4 to v5) on the same real messages.** The v4 model never saw this kind of data;
it is scored here only to show what the new data changed:

{{FRAUD_REAL_COMPARE}}

![Figure 6.3 F1 score of each candidate on each test set](fraud_models)

False alarms and catches on the Indian test set, by kind of message:

{{FRAUD_FALSE_ALARMS}}

Size and speed:

{{FRAUD_COST}}

![Figure 6.4 Calibration of the shipped fraud model on the test split](calibration)

## 6.8 What the results mean

**Version 5 (current).** Three changes were made, without removing anything: (1) 2,500 real reported
scam SMS and about 900 real adverts and personal messages from Scam Shield were added to training;
(2) a third transformer, Multilingual MiniLM, was fine-tuned; (3) an ensemble of three (TF-IDF +
DistilBERT + MiniLM) was added as a candidate. The fixed rule chose the three-member ensemble.

- **Real-world catch rate rose sharply.** On real reported scams the old v4 model caught 62%; v5
  catches about 90%, while flagging fewer real adverts (19% against 30%).
- **The three-member ensemble is best on validation and test**, but only a little better than the
  two-member one. On the Indian set the two-member ensemble would have been better (F1 0.82 against
  0.79), but the rule was fixed in advance, so it was not switched (see Q42b).
- **On the Indian set v5 catches more scams but raises more false alarms**: 48 of 51 scams caught with
  23 false alarms, against 45 and 17 for v4. The development laptop gave exactly the same numbers as
  the GitHub machine.
- **MiniLM alone flags many real adverts (31%)**, so it is not good enough on its own; inside the
  ensemble its different mistakes help.
- **The validation and test splits now contain real Scam Shield messages**, which are harder, so the
  v5 scores cannot be compared directly with the v4 scores. The real-SMS table above compares them on
  the same messages.
- **The cost:** the shipped bundle is 123 MB, and one message takes about 9 ms on a CPU instead of 4 ms.

**Earlier versions (kept for the record).**

- **Bigger is not automatically better.** With about 5,400 training messages, DistilBERT (English) and
  the simple TF-IDF model are almost equal on their own, and the simple model is better on the
  separate Indian set. Character n-grams already capture the strongest scam cues (OTP, KYC, fee).
- **Together they are slightly better.** The two make different mistakes, so their average had the best
  PR-AUC and F1 on validation, and the rule chose it. It also has the best F1 on the test split. The
  gain is small, so it should not be oversold.
- **The choice was not changed after seeing the Indian results**, where the simple model has fewer
  false alarms. Picking a model by its test result would make that result meaningless.
- **Data mattered more than the model.** Three data steps changed the results most. (1) Masked text and
  adverts from four Indian brands cut the simple model's false alarms on Indian adverts from 42 to 7 of
  178. (2) After release a probe showed that "rent your bank account to us" was rated low risk: no
  dataset contained that scam. (3) Adding 160 scams in ten missing types with 100 honest look-alikes
  raised the share of Indian scams caught from 69% to 88%, and F1 from 0.71 to 0.80.
- **That last step had a cost and a caveat.** False alarms on adverts from unseen brands rose from 10 to
  14 of 80. And the new examples were written after the Indian test messages had been read, so the
  gain may be somewhat optimistic; only a new, independent set can confirm it.
- **The test split also became harder**: it now contains the new scam types, where the model is weakest,
  so F1 moved from 0.927 to 0.904. The two numbers are not directly comparable.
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
- The real reported SMS (Scam Shield) come mostly from English-speaking countries (USPS, toll, bank
  and phone-company scams), not India. Their links and numbers were hidden by the dataset (`<URL>`,
  `<PHONE_NUMBER>`), so the models learn wording, not links. A few reports are genuine bank
  messages that people reported because a scammer was involved, so a little label noise remains.
- The 8-bit transformers round numbers slightly differently on different processors. On the
  development laptop the shipped v5 model caught 48 of 51 Indian scams with 23 false alarms, exactly
  as on the GitHub machine.
- The fraud probability describes the wording of the message, not its links or files; those are
  judged by other modules and appear in the risk score.
- Nothing is learned automatically from users. Feedback is reviewed by a person and exported for a
  deliberate retraining.

## 6.11 Specialised models for links, emails, job adverts and scam type

Files: `training/train_feature_models.py`, `app/modules/feature_models.py`. They were trained on
GitHub Actions and are installed as one bundle with pinned checksums. Results on held-out test data:

{{FEATURE_TABLE}}

A score inside one dataset is flattering, so each model was also tested on a source it never saw:

{{FEATURE_UNSEEN}}

**Link model.** Two members are averaged: character groups of 2 to 5 letters with logistic
regression, and 23 numbers describing the link's shape (length, dots, digits, look-alike brand...)
with gradient boosting. Every website is kept in only one split, and "https://www." is removed because
in public data it gives the answer away. The first version scored 0.90 but **flagged 39% of genuine
bank and government pages**, because public datasets contain almost no honest login pages, so it
had learned "login means phishing". It was not shipped. A new dataset of about 4,000 genuine pages from
148 reputable sites was built from the open Common Crawl archive, and the model was retrained. It
warns only above the probability at which 97% of its validation warnings were right, and the service
never asks it about official brand domains or registry-restricted ones such as .gov.in.

**Email model.** Phishing and honest emails in public collections come from different archives, so a
model can cheat by recognising the archive. Words found in only one archive were therefore removed,
addresses, links and numbers were replaced by placeholders, and false alarms were measured on an
archive that was never used in training. Its weak point: when trained without any advance-fee
("Nigerian prince") emails, it recognised almost none of them, so it knows the kinds of fraud it was
shown, not every new kind.

**Job-advert model.** It is right in most of its warnings but misses about half of fake adverts, and it
does not work on short messages. It is used only for job texts of 60 words or more, and when it finds
nothing the report says that this is not a sign that the job is genuine.

**Scam-type model.** It chooses among 18 types (17 until version 1.1 added advance-fee scams from the real data) when the fraud model has raised a warning. No public
dataset covers UPI, investment, task, impersonation, extortion, tech-support, romance, marketplace,
money-mule and crypto scams together, so 160 example scams were written for this project, plus 100
honest messages on the same topics for the fraud model. They are invented examples written with an AI
assistant, not real messages. Rules and the model vote together; if a rule saw a fee being asked, the
more exact type "training-fee scam" is kept.

**Version 1.1 adds real scams.** Real reported SMS from Scam Shield were mapped onto Detecto's types
(for example `bank_account` to banking, `toll_fine` and `government_tax` to impersonation, `login_alert`
and `otp_theft` to credential theft). Families that do not fit one type (`job_task`, `other`, charity,
business email) were left out. The big families are capped so one type cannot drown the rest. The
cap was chosen **by cross-validation on the training data only**, with a rule fixed beforehand
(highest mean of the accuracy on Indian/authored rows and on real rows):

| Real scams per type | Indian and authored rows right (CV) | Real rows right (CV) | Mean |
|---|---|---|---|
| 0 (version 1.0) | 0.844 | - | - |
| 100 | 0.834 | 0.700 | 0.767 |
| 200 | 0.809 | 0.761 | 0.785 |
| 400 | 0.796 | 0.798 | 0.797 |
| **600 (chosen)** | 0.794 | 0.814 | **0.804** |

On 830 **real** scams it had never seen (Scam Shield's test split, near-copies removed), version 1.1
names the right type 83% of the time, while the rules alone manage 15% (they were written for Indian
wording). **The honest cost:** on the 42 unseen Indian scams it fell from 90% to 76% (rules 74%; rules
or model right 90%). Real-world coverage was judged more important, and in a scan the rules still vote
alongside the model.

## 6.13 Model cards

A **model card** is a one-page summary of a trained model: what it is, how it was built, how well it
works and where it fails (Mitchell et al., 2019). The cards below are **generated automatically** from
the result files that training writes (`training/reports/*.json`), and the settings are read out of the
trained model files themselves (`training/model_info.py`), so they always match the code that ships.

How to read them:

- **Precision**: of the messages the model flagged, the share that really were fraud.
- **Recall**: of the real fraud messages, the share the model flagged.
- **F1**: one number combining precision and recall (their harmonic mean).
- **PR-AUC**: how well the model ranks fraud above non-fraud at every threshold (1.0 is perfect).
- **Brier score**: the average squared gap between the probability and what really happened (lower is
  better); it checks calibration.
- **TN / FP / FN / TP** (the confusion matrix): true negatives, false alarms, missed fraud, caught fraud.
- **Margin**: the raw score a model gives before calibration; Platt scaling turns it into a
  probability with p = sigmoid(a x margin + b).

{{MODEL_CARDS}}

## 6.14 Where machine learning is not used, and why

| Part | Why not |
|---|---|
| Antivirus, SPF/DKIM/DMARC, TLS, domain age, threat feeds | These are exact facts. A model could only guess what can be looked up |
| SSRF guard, upload checks, masking | Security needs fixed, testable rules, never probabilities |
| QR decoding | A solved problem; the text or link inside goes to the models |
| Final risk score | No public data links complete multi-part cases to outcomes, so a learned score could not be tested honestly |
| Images | The OCR engine is itself a pre-trained neural network; the text it reads goes to the models |

## 6.15 Robustness: disguised scams

Scammers change spelling to slip past filters: digits for letters ("0TP", "acc0unt"), look-alike
Cyrillic letters ("аccоunt" looks Latin but is not), spaced or dotted letters ("K.Y.C"), invisible
characters, emoji inside words and full-width letters. A model that never saw these tricks can miss
the message completely.

**Defence.** File: `app/modules/normalise.py`. Before the rules and the fraud model read a message,
Detecto rewrites it the way a person would read it: Unicode NFKC normalisation (outside Devanagari,
which NFKC would change), invisible characters removed, look-alike letters swapped inside Latin words,
emoji and symbols removed from inside words, and digits or spaced letters undone **only when the
result is a known scam word** (so "2GB", "4G" or "COVID19" stay as written). Russian and Hindi text is
left alone; 15 unit tests check both the tricks and the text that must not change.

**Test.** File: `training/eval_robustness.py`. 400 real reported scams (Scam Shield test split) plus all
51 scams of the Indian set were disguised in each of seven ways. The attack picks **random words**
(each word of four or more letters with probability one half), not the defence's word list, so the
defence is not tested on its own answers. The share caught (fraud probability 0.5 or more; any rule
hit) without and with the defence:

{{ROBUSTNESS}}

What it shows: every disguise lowered the catch rate of the unprotected model (from 90% to as low as
70% for digits in place of letters), and the defence won back most or all of the loss: look-alike
letters, invisible characters and full-width letters are fully undone (back to 90%), and a random mix
of disguises is caught 87% of the time instead of 83%. False alarms on 382 honest messages stayed
exactly the same (11.0%), so the defence costs nothing on normal text. The rules alone catch fewer
of these messages, because they were written for Indian wording and the real scams are mostly
American and British; they too gain from the defence. Digits for letters are only undone for words
in the defence's list, so that attack is still the hardest. The test uses Detecto's own attack
generator; a determined attacker could find other tricks.

## 6.16 Scam campaigns

File: `app/intelligence/campaigns.py`. Reports in the reviewed scam database are linked when there is
evidence that they belong together: their wording is similar (character 3-5-gram TF-IDF cosine
similarity at or above a threshold, computed after undoing disguises), or they share a phone number,
UPI ID, e-mail, wallet or website domain. Linked reports form a campaign (connected components,
found with a union-find structure). Each campaign records how many links came from wording and how
many from shared evidence, so a reviewer can check every grouping. No model guesses here: two
reports are grouped only on these two kinds of evidence.

**Choosing the threshold.** File: `training/eval_campaigns.py`. A campaign should contain one kind of
scam, so purity was measured against the scam family labels of 2,000 real reported scams. The rule,
fixed beforehand, was: the lowest threshold whose campaigns are at least 95% pure on the training
split (lower means more reports are grouped). Then the test split was measured:

{{CAMPAIGN_EVAL}}

Families are broad (one family such as "bank account" holds many campaigns), so a family is not
expected to form one campaign; only mixing families inside one campaign counts as an error.

**What the first evaluation found.** The first run put about 800 unrelated scams into one "campaign".
Two flaws were to blame, and both were fixed before the numbers above were produced. (1) The
evaluation itself: Scam Shield hides links and numbers with placeholders, and Detecto's loader fills
every placeholder with the same fake link, so hundreds of scams seemed to share one website; the
evaluation now keeps the placeholders. (2) The method: link shorteners and shared hosts (bit.ly,
blogspot.com...) are used by unrelated people, and phone numbers are stored masked (only the last two
digits kept), so different numbers looked identical. Neither is evidence of the same operation, so
both the campaigns and the fraud graph now ignore them (`link_key` in `app/intelligence/graph.py`).
The test split was looked at in that first run as well, so it is not perfectly untouched; the fixes
were made for the reasons above, not to raise a score.

In the running system the threshold is 0.6: about one report in nine joins a campaign, and about
nine in ten of those campaigns hold a single kind of scam. Lower thresholds group more reports but
mix kinds of scam; higher ones group almost nothing.

## 6.17 Are the explanations faithful?

Detecto highlights the phrases that made the fraud model say "fraud" (occlusion: each phrase is
removed in turn, and the phrases whose removal lowers the fraud log-odds most are shown). An
explanation is **faithful** if those phrases really drive the decision. File:
`training/eval_explanations.py`. For scams the model flags (real reported and Indian), the top
highlighted phrases were deleted, and separately the same number of random phrases of the same size.
The average fall in fraud probability, and the share of messages that fell below 0.5:

{{EXPLANATIONS}}

Deleting the single top highlighted phrase lowers the probability about four times as much as a random
phrase, and deleting three highlighted phrases pushes 40% of the flagged scams below 0.5, against 11%
for random phrases. So the highlights point at what the model actually uses. (The other 60% stay
flagged because scam messages usually contain several warning phrases.)

## 6.18 A small model that runs in the browser (distillation)

The shipped ensemble is about 123 MB, too large for a web page or browser extension. **Knowledge
distillation** trains a small "student" model to copy a large "teacher". File:
`training/train_student.py`, run on GitHub by `train-student.yml`.

- **Student:** TF-IDF of words and word pairs (8,000 features) and character 3-5-grams (16,000
  features), sublinear term frequency, logistic regression (C = 4).
- **Targets:** half the true label plus half the teacher's fraud probability for labelled training
  messages, and the teacher's probability alone for 6,000 extra real messages without a label in our
  data; logistic regression learns from these soft targets by seeing each message twice, as fraud with
  weight p and as not fraud with weight 1 - p. Calibrated with Platt scaling on the validation split.
- **Export:** plain JSON (vocabulary, IDF weights, coefficients, calibration), 554 KB. The website
  (`src/lib/student.ts`) and the extension (`student.js`) compute the same TF-IDF and logistic
  regression in JavaScript. Reference answers are computed in Python **from the exported JSON**, and
  tests require the browser to match them within one millionth, on English, Hindi and emoji text.

{{STUDENT}}

The student is about 220 times smaller, slightly weaker than the teacher (real-SMS F1 0.927 against
0.935) and agrees with it on 93 to 96% of decisions. In the scanner and the extension popup it gives
a live "on-device estimate" while the user types, for messages of 4 to 120 words, without sending
anything; it reads only the wording, never says "safe", and the full analysis still happens when
the user presses Analyze Now. It does not apply the disguise normalisation of Section 6.15.

<<PAGEBREAK>>
