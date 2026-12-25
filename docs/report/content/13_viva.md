# 13. Viva Preparation: Questions and Answers

Short answers to questions an examiner is likely to ask. Each points to the chapter with details.

## 13.1 The project in general

**Q1. What is Detecto, in one sentence?**
A free web system that checks suspicious messages, links, screenshots, QR codes and documents for
fraud and explains its answer with evidence, next steps and honest limitations.

**Q2. What problem does it solve that others do not?**
It accepts every common scam channel in one place, explains every finding, combines many independent
checks, focuses on Indian scams, and never pretends to be certain. (Chapter 1.)

**Q3. Who are the users?**
Ordinary people, their families, victims who need to report, investigators, developers and
administrators. (Section 3.1.)

**Q4. Why is it called "Check Before You Trust"?**
Because the aim is to give people a habit and a tool for checking content before they act on it.

**Q5. What is out of scope and why?**
Deepfakes, voice scams, language detection, phishing simulators and quizzes. They need different data
and doing them badly would reduce trust in the rest. (Section 1.5.)

## 13.2 Architecture

**Q6. Describe the architecture.**
Three programs talking over HTTP: a React frontend, a Node.js/Express gateway, and a Python/FastAPI
AI service. The browser can only reach the gateway; only the gateway can reach the AI service, using
a secret internal token. (Chapter 4.)

**Q7. Why not put everything in one program?**
Python is best for ML and documents; Node/React for the web. Separation also limits damage: the
analysis service is never exposed to the internet.

**Q8. Why are scans asynchronous?**
OCR and link checks can take seconds. The gateway returns 202 with a scan ID at once, and the page
polls for real progress instead of freezing.

**Q9. How do the three parts agree on the report format?**
It is defined once as Pydantic models; a script generates the TypeScript types and a JSON Schema, and
CI fails if they differ. (Section 4.2.)

**Q10. What database do you use and how is data deleted?**
MongoDB with TTL indexes: each record has an `expiresAt` date and MongoDB deletes it automatically
(reports after 24 hours, cases after 30 days).

## 13.3 Detection

**Q11. How does Detecto know what kind of file it received?**
From the file's first bytes (magic bytes), not its name. A program renamed `invoice.pdf` is still
recognised and rejected.

**Q12. What are the rules and why use them when you have ML?**
{{RULE_COUNT}} hand-written patterns for known scam techniques. They are exact, fast and explainable, catch
Indian-specific patterns that public datasets lack, and work even when the model is unsure.

**Q13. How do you avoid flagging genuine bank messages that say "never share your OTP"?**
Negation guards: if "never", "do not", or Hinglish "mat", "kabhi", "nahi" appear right before or inside
the match, the OTP rule does not fire.

**Q14. How do you handle "O.T.P" or hidden characters?**
De-obfuscation removes zero-width characters and joins spaced-out letters before matching, and the
trick itself becomes a warning sign.

**Q15. How are links checked?**
Look-alike checks without network access; feeds and blacklist; a safe fetch of the page through the
SSRF guard; checks of password fields and forms on the page; site-icon checks; and, at the same time,
DNS, RDAP registration date and TLS. (Section 5.5.)

**Q16. What is a look-alike domain? How do you detect it?**
A domain that imitates a brand (`paypa1.com`, `sbi-kyc-update.co`, letters from other alphabets). We
normalise confusable characters, split the domain into words and measure edit distance to {{BRAND_COUNT}} brand
names.

**Q17. Is a new domain proof of fraud?**
No. Many honest sites are new. Domain age under 30 days is only a weak signal.

**Q18. What is the favicon check?**
A fake page often copies a brand's icon. We flag pages that load the icon from the real brand's
domain, and compare the page's own icon with the brand's icon using a 64-bit perceptual hash
(dHash); at most 5 different bits counts as a match.

**Q19. What threat feeds do you use and do you send users' links to them?**
OpenPhish, Phishing.Database and optionally URLhaus. They are downloaded and matched on our server,
so users' links are never sent to them.

**Q20. How does the antivirus work?**
Files are streamed to a ClamAV daemon using its INSTREAM command. A match is critical evidence and the
file is never opened. If no engine is connected or the scan fails, the report says so. It is tested
in CI against a real ClamAV with the EICAR test file.

**Q21. How are emails checked?**
SPF, DKIM and DMARC results from the receiving server's header; Reply-To and Return-Path mismatch;
display names that claim a brand; link text that shows a different domain; attachments are analysed
as separate inputs.

**Q22. How are QR codes handled?**
Decoded with OpenCV. UPI payment requests are explained (payee and amount), and links inside QR codes
go through link analysis.

## 13.4 Machine learning

**Q23. What models are used?**
A spam model (TF-IDF + logistic regression on the UCI SMS Spam Collection) for explanations, and a
fraud model that gives the calibrated fraud probability. For the fraud model we compared TF-IDF +
logistic regression, three fine-tuned transformers (DistilBERT, multilingual DistilBERT, multilingual
MiniLM) and two ensembles; the shipped one averages TF-IDF, DistilBERT and MiniLM. Four specialised
models handle links, emails, job adverts and scam type. Each has a model card in Section 6.13.

**Q23b. Does every feature have its own machine-learning model?**
No, on purpose. Message text, links, emails, job adverts, scam type and OCR use models. Facts that can be
looked up (virus signatures, SPF/DKIM, domain age, feeds) and security checks use exact rules, because
a model could only make them less reliable. (Section 6.14.)

**Q23c. Tell me about a model that failed.**
The first link model scored 0.90 on its own test but flagged 39% of genuine bank and government pages,
because public data has almost no honest login pages. We built a new dataset of about 4,000 genuine
pages from Common Crawl and retrained; in the running service at most 1 of 66 genuine addresses in our
test list is flagged.

**Q23d. Which datasets did you create yourselves?**
Genuine links of 148 reputable sites (from Common Crawl), 160 scam messages in ten types with 100 honest
look-alikes (written with an AI assistant), and a hand-labelled Indian test set of 328 messages.

**Q24. Which fraud model is used and why?**
{{FRAUD_CHOSEN}}. It had the highest validation PR-AUC, which was the selection rule we fixed before
training.

**Q25. Did DistilBERT beat the simple model?**
They are nearly equal. DistilBERT is slightly ahead on validation and test PR-AUC, the simple model is
better on the separate Indian set. Because they make different mistakes, averaging them works better
than either alone, and in version 5 the average of three (with MiniLM) had the best validation PR-AUC,
so our rule, fixed in advance, chose it.

**Q25b. Why add MiniLM instead of replacing the old models?**
A different kind of model makes different mistakes, and averaging models whose mistakes differ cancels
some of them. MiniLM is multilingual and trained to understand meaning, unlike DistilBERT's English
word pieces. Alone it was not better (it flagged 31% of real adverts), but inside the ensemble it
raised validation PR-AUC from 0.972 to 0.976. Nothing was removed; the rule decided what ships.

**Q25c. What changed in version 5 and how much did it help?**
We added 2,500 real reported scam SMS and about 900 real adverts and personal messages (Scam Shield,
from the IMC 2025 smishing study, CC BY 4.0), plus MiniLM. On an independent set of 972 real messages
(near-copies of training data removed), the share of real scams caught rose from 62% (v4) to about
90%, and false alarms on real adverts fell from 30% to 19%. On our Indian set it catches 48 of 51
scams instead of 45, but with 23 false alarms instead of 17.

**Q25d. What is a model card and what is in yours?**
A short standard summary of a trained model (Mitchell et al., 2019). Ours list the version, base
model and architecture, parameter count, every training setting (epochs, batch size, learning rate,
optimiser, token limit; or n-gram ranges, vocabulary size, C, tree settings), the data and splits,
training time and machine, calibration, all results with confusion matrices, speed, size and
limits. They are generated from the training result files, so they cannot go out of date.

**Q26. What is TF-IDF?**
A way to turn text into numbers: how often a word appears in this message, down-weighted if it
appears in many messages.

**Q27. Why logistic regression?**
Fast, works well with TF-IDF, and its score is a sum of word weights, so explanations are exact.

**Q28. What is fine-tuning?**
Taking a model pre-trained on general text (DistilBERT) and training it a little more on our labelled
messages.

**Q29. Why quantise the transformer to 8-bit ONNX?**
To make it about four times smaller and faster on a CPU, without needing PyTorch on the server. All
results were measured on that 8-bit file.

**Q30. Which datasets did you use and what are their licences?**
The SMS Phishing Dataset (Mishra and Soni, CC BY 4.0, real SMS with smishing labels), an audited
synthetic Indian scam dataset (CC BY 4.0), 165 real Indian adverts (Apache-2.0), and the UCI SMS Spam
Collection (CC BY 4.0) for the spam model.

**Q31. Why did you reject some datasets?**
One had only 743 distinct messages in 10,000 rows (repeated templates would give falsely perfect
scores); another labelled ordinary telemarketing as scams.

**Q32. What is data leakage and how did you prevent it?**
When the same or nearly the same message appears in training and test, the test score is falsely
high. We grouped near-duplicates (character 4-gram cosine similarity of 0.75 or more) and kept each
group inside one split.

**Q33. Why mask phone numbers before training?**
The service masks personal details before the model sees them, so training must see the same masked
text; otherwise the model learns from patterns it will never see in real use.

**Q34. Which metric did you use to choose models and why?**
PR-AUC on the validation split. Fraud is the rarer class, and PR-AUC is not flattered by easy
"not fraud" examples the way accuracy is.

**Q35. Explain precision and recall with an example.**
If the model flags 100 messages and 90 are really fraud, precision is 0.90. If there were 120 fraud
messages and it caught 90, recall is 0.75.

**Q36. What does "calibrated" mean?**
Among messages given a probability of about 0.8, about 80% really are fraud.

**Q37. How did you calibrate?**
Platt scaling: fit p = 1 / (1 + e^-(a x margin + b)) on the validation split.

**Q38. How do you measure calibration?**
Brier score (average squared error of the probability) and expected calibration error (average gap
between stated and actual rates in ten bins), plus a calibration chart.

**Q39. Why is the fraud probability shown only for short messages?**
The model was calibrated on SMS-length text. For long documents the number would not mean what it
says, so we show no probability and use the model only as a hint.

**Q40. How do you explain the transformer's decision?**
Occlusion: remove one phrase at a time and measure how much the fraud log-odds drop; the phrases with
the biggest drop are highlighted.

**Q41. What is the separate Indian test set?**
328 hand-labelled messages from a different source, never used for training or tuning. Adverts are
split into brands seen in training and brands never seen, to test generalisation honestly.

**Q42. What were the main results?**
The exact tables are in Section 6.7. Lessons: (1) better data helped more than a bigger model: masking and
Indian adverts cut false alarms, and adding missing scam types raised the Indian scams caught from 69%
to 88%; (2) the ensemble was slightly better than either model alone; (3) every model is weaker on
the separate Indian set than on its own test data, which is why an independent test is needed.

**Q42a. How do you know the real-SMS test is fair?**
It is the dataset's own test split, never used for training or choosing. Before testing, any test
message whose character 4-gram similarity to any training message was 0.75 or more was removed, so
the model is not just recognising a copy. It is still the same dataset family as part of the training
data, so it is "unseen messages", not "unseen kinds of scam".

**Q42b. The simple model did better on the Indian set. Why did you not switch to it?**
Because the rule (best validation PR-AUC) was fixed before training. Choosing a model by its test
result turns the test set into training data and makes the reported result too optimistic.

**Q43. Does the system learn from users automatically?**
No. Feedback goes to a human review queue; retraining is a deliberate manual step.

**Q44. Where was the transformer trained?**
On a free GitHub Actions runner (16 GB RAM, CPU only) by the `train-fraud-model.yml` workflow, because
the laptop has no GPU and little free memory. In version 5 the three transformers took about 32, 45
and 34 minutes (DistilBERT, multilingual DistilBERT, MiniLM). The result is published as a GitHub release with
checksums.

**Q44a. Can a scammer beat Detecto by writing "0TP" or using look-alike letters?**
Partly, and we measured it. We disguised 451 real scams in seven ways; without protection the model's
catch rate fell from 90% to as low as 70%. Detecto now normalises text first (undoes look-alike
letters, invisible characters, full-width letters, emoji inside words, and digits or spaced letters
when the result is a known scam word). That brought most disguises back to 90% and did not change
false alarms on honest messages. Digits for letters remain the hardest (80%), because only words in
our list are undone. (Section 6.15.)

**Q44b. Why not undo every digit-for-letter swap?**
Because "2GB", "4G", "COVID19" or "Rs500" would be damaged. Undoing a swap only when the result is a
known scam word keeps honest text unchanged; a unit test checks such honest texts.

**Q44c. How are scam campaigns found? Is it machine learning?**
No model is trained. Two reviewed reports are linked when their wording is at least 60% similar (TF-IDF
character n-grams, after normalising) or they share a phone number, UPI ID, e-mail or website; linked
reports form a campaign (connected components with union-find). Every campaign shows why its members
were linked. The threshold was chosen on real scams by a rule fixed beforehand. (Section 6.16.)

**Q44d. What went wrong in the campaign evaluation and what did you do?**
The first run made one giant campaign. Placeholder links in the dataset looked like one shared
website, link shorteners such as bit.ly linked unrelated scams, and masked phone numbers (only two
digits kept) looked identical. We fixed the evaluation and stopped treating shorteners, shared hosts
and masked values as evidence, in both the campaigns and the fraud graph, and said so in the report.

**Q44e. How does the WhatsApp chat analysis work?**
A WhatsApp "Export chat" file is recognised, each message is scored by the rules and the fraud model,
and each is tagged with scam steps: trust, opportunity, payment request, pressure. Slow scams (romance,
task, investment) follow the order trust, opportunity, payment, which no single message shows. Names
become "Person A/B". (Section 5.6.)

**Q44f. How do you detect a fake login page that copies a bank's logo, without a browser?**
From the page's HTML: a logo image loaded from the bank's own servers, a logo file named after the bank
on a password page, or a small same-site logo whose picture hash matches the bank's icon. We never
render the page, because rendering would run the page's own scripts.

**Q44g. How does the UPI ID or phone lookup protect privacy?**
It searches only reviewed data. Phone numbers inside scam reports are stored masked, so numbers are
checked only against the reviewed blacklist, which stores full values only after two reviewers
agree. "No reports" is never shown as "safe".

**Q44h. What is knowledge distillation and why did you use it?**
Training a small "student" model to copy a large "teacher". Our 123 MB ensemble cannot run in a
browser, so a 554 KB TF-IDF student learned from the teacher's probabilities (and from 6,000 extra
messages that only the teacher labelled). It agrees with the teacher on 93 to 96% of decisions and runs
in the website and the extension without sending the message anywhere.

**Q44i. How do you know the JavaScript model gives the same answers as the Python one?**
The Python training script computes reference probabilities from the exported JSON itself, and tests
in both the website and the extension require every one of 44 reference messages (English, Hindi,
emoji) to match within one millionth.

**Q44j. How did you test that the highlighted words are the real reasons?**
With a deletion test: removing the top highlighted phrase lowered the fraud probability by 0.124 on
average, a random phrase of the same size by 0.029. A faithful explanation must beat random deletion,
and ours does by about four times.

**Q44k. What is PSI and what does your model monitor do?**
The population stability index compares two distributions: the sum over bands of (new share - old
share) x ln(new / old). We count, per day and without content, how many messages fall in each tenth of
the fraud-probability scale and compare the last 30 days with the release. Above 0.25 means the model
is seeing different data and should be retrained.

**Q44l. Did you test Detecto with real users?**
We built the study (tasks, the System Usability Scale, explanation and trust ratings, anonymous
storage and automatic scoring with a confidence interval), but no participants had taken part when
the report was written, so we report no usability numbers rather than invent them.

**Q44m. Can Detecto run on several servers?**
The gateway can: with REDIS_URL set, rate limits are shared through Redis, tested in CI with a real
Redis server. The AI service keeps jobs in memory, so several AI instances would need sticky routing.

**Q44n. Why no Tamil, Telugu, Malayalam or Bengali support?**
We found no openly licensed, real, fraud-labelled data in those scripts: one set has no licence and is
available only on request, another is machine-translated spam. Without such data the probability would
be uncalibrated, so Detecto says it cannot analyse those scripts instead of guessing.

## 13.5 Scoring

**Q45. What are the four quantities and why keep them separate?**
Risk score (severity of all evidence, not a probability), model confidence (how sure the model is of
its own answer), fraud probability (calibrated, from wording only) and external evidence strength.
Mixing them would mislead users, for example a 90 risk score is not a 90% chance of fraud.

**Q46. Explain noisy-OR.**
Each independent warning sign has a strength e. The combined risk is 1 - (1 - e1)(1 - e2)... It grows
with each independent sign, never exceeds 100%, and the same sign counted twice is avoided by grouping.

**Q47. What are hard-evidence floors?**
Minimum risk scores for very strong evidence: antivirus match 95, phishing feed 85, Detecto blacklist
80, VirusTotal (3+ engines) 70, community domain list 65.

**Q48. When is the verdict "inconclusive"?**
When nothing could be analysed, or too little readable content was found, or everything was only
partly readable with no signals. It is never shown as "safe".

**Q49. Can a message with a low fraud probability get a critical verdict?**
Yes, for example if its link is on a phishing feed or its attachment contains malware. The fraud
probability describes only the wording.

## 13.6 Security and privacy

**Q50. What is SSRF and how do you prevent it?**
Tricking a server into visiting internal addresses. We allow only public addresses, re-check every
redirect, connect only to the checked IP (against DNS rebinding), and limit time, size and redirects.

**Q51. How do you handle malicious files?**
Magic-byte type checks, size and zip-bomb limits, antivirus, and parsing in separate processes with
time and memory limits. Nothing uploaded is ever executed.

**Q52. How do you protect personal data?**
Masking before storage, upload deletion, 24-hour report expiry, content-free logs, downloaded threat
feeds, and a list of every outside call in each report.

**Q53. Why check a checksum before loading a model?**
joblib files are Python pickles and can run code when loaded. We only load files whose SHA-256 matches
the value recorded at training time.

**Q54. How are passwords and API keys stored?**
Passwords with bcrypt; API keys as SHA-256 hashes, shown to the user only once.

**Q55. How does the breached-password check keep the password private?**
k-anonymity: the browser sends only the first five characters of the password's SHA-1 hash; the full
password never leaves the device.

## 13.7 Features, testing and deployment

**Q56. What is the complaint pack?**
A draft for cybercrime.gov.in built from an investigation case: suggested category, description,
suspect identifiers, evidence list, checklist, and marked fields the victim must fill. Detecto never
files anything itself.

**Q57. What is a PWA and what does "Share to Detecto" do?**
A Progressive Web App can be installed like an app. On Android, the installed Detecto appears in the
share menu, so a WhatsApp message or screenshot can be sent straight into the scanner.

**Q58. How many tests are there and what do they cover?**
{{TEST_TOTAL}} automated tests across the AI service, gateway, frontend, extension and SDKs, run on
every change, plus a live smoke test and model evaluations. (Chapter 10.)

**Q59. What does the CI pipeline do?**
On every push: lint, format check, type check, contract check, all tests (including a real ClamAV and
a real MongoDB), production builds, and a dependency audit.

**Q60. What are the main performance results?**
On a 2-core laptop without a GPU: text in about 0.35 s; documents well under 4 s; links about 3 to
5 s with live lookups; a screenshot about 3 to 5.5 s once warm (11 to 12 s for the first one after
start-up); repeat checks come from a cache.
(Chapter 11.)

**Q61. How would you deploy it for free?**
Frontend on Vercel or Cloudflare Pages, gateway and AI service on Render, database on MongoDB Atlas M0;
ClamAV optionally on a host with more memory. (Section 11.4.)

**Q62. What are the biggest limitations?**
Limited real Indian training data; OCR on large photos is slow without a GPU; the Indian test set was labelled by one pass; some
parts (deployment, phone share, browser tests) still need to be verified outside the development
machine. (Chapter 12.)

**Q63. What would you improve with more time?**
Collect and double-label real recent Indian scams and retrain; faster OCR; deployment with monitoring;
regional languages with real data.

**Q64. What did you learn?**
Data quality matters more than model size; honest evaluation needs grouped splits and an independent
test set; security must be designed in from the start for a system that handles hostile input.

<<PAGEBREAK>>
