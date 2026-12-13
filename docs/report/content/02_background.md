# 2. Background and Related Work

This chapter explains, in plain words, the ideas that Detecto is built on. Each idea is used
somewhere in the system, and the later chapters point back here.

## 2.1 Types of online fraud that Detecto targets

| Type | What it looks like | Main warning signs |
|---|---|---|
| Phishing / smishing | A message or email that leads to a fake login page | Urgency, look-alike link, request for password or OTP |
| KYC / bank fraud | "Your KYC is pending, account blocked" | Threat, link or call-back number, request for OTP or PAN |
| UPI fraud | "Enter your UPI PIN to receive money", collect requests | PIN requested to *receive*, unexpected payment request |
| Job and task scams | Paid "registration", likes for money, prepaid tasks | Fee for a job, Telegram tasks, unrealistic pay |
| Lottery / prize | "You won 25 lakh, pay processing fee" | Unexpected win plus a fee |
| Impersonation / digital arrest | Police, CBI, customs, courier threats | Authority plus threat plus secrecy |
| Courier contraband | "Your parcel contains drugs or fake passports" | Courier name plus illegal items plus transfer to "police" |
| Sextortion | Threat to leak private photos or videos | Threat plus payment demand |
| Money mule | "Rent your bank account for commission" | Lending an account, UPI ID or SIM for money |
| Business email compromise | "We changed our bank details" | Payment redirection, display-name spoofing |
| Malicious files | Documents with macros, disguised programs | Macros, scripts, executable inside an archive |

## 2.2 Rule-based detection

A **rule** is a hand-written pattern, for example "the words *share* and *OTP* within 40 characters
of each other". Rules are written as **regular expressions** (a small language for describing text
patterns). Their strengths are that they are exact, fast and explainable: the report can show the
exact words that matched. Their weakness is that they only catch what someone thought of. Detecto
uses rules as one input among many, and protects against simple tricks: it removes invisible
characters and joins spaced-out words (for example "O.T.P") before matching, and it ignores
negations such as "never share your OTP" (common in genuine bank messages).

## 2.3 Machine learning for text

**Machine learning (ML)** means learning a pattern from labelled examples instead of writing it by
hand. For text, the model must first turn words into numbers.

- **TF-IDF** (term frequency x inverse document frequency) counts how often a word or a few
  characters appear in a message, giving less weight to words that appear everywhere ("the", "is").
  Detecto uses word pairs (bigrams) and character groups of 3 to 5 letters, which also catch
  misspellings like "acc0unt".
- **Logistic regression** learns one weight per feature and adds them up into a score (log-odds).
  Because the score is a simple sum, Detecto can show exactly which words pushed it up.
- **Transformers** such as **BERT** read the whole sentence and learn word meaning from context.
  **DistilBERT** is a smaller, faster version of BERT (about 66 million parameters), made by
  "distillation", meaning a small model is trained to copy a big one. **Fine-tuning** means taking
  a model already trained on general text and training it a little more on our task.

## 2.4 Measuring a classifier

A classifier answers "fraud" or "not fraud". Four outcomes are possible:

| | Really fraud | Really not fraud |
|---|---|---|
| Model says fraud | True positive (TP) | False positive (FP): a false alarm |
| Model says not fraud | False negative (FN): a missed scam | True negative (TN) |

- **Precision** = TP / (TP + FP): of the messages flagged, how many really were fraud.
- **Recall** = TP / (TP + FN): of all fraud, how much was caught.
- **F1** = the balance of precision and recall (their harmonic mean).
- **PR-AUC** (area under the precision-recall curve) summarises precision and recall over every
  possible threshold. It is the main score used in Detecto because fraud is the rarer class, and
  PR-AUC is not flattered by the many easy "not fraud" messages the way accuracy is.
- **Accuracy** is not used to choose models: if only 18% of messages are fraud, a model that always
  says "not fraud" is already 82% accurate while being useless.

## 2.5 Train, validation and test splits

Data is divided into three parts. The model learns from the **training** split. Choices such as
which model to keep are made on the **validation** split. The **test** split is used once, at the end,
to report the final result. If the same message (or a near-copy) appears in both training and test,
the test score is falsely high, which is called **leakage**. SMS datasets contain many template
copies, so Detecto groups near-duplicate messages and keeps each group inside one split (a
**grouped split**).

## 2.6 Calibration and probability

Many models output a number between 0 and 1, but that number is not automatically a probability.
A model is **calibrated** if, among all messages it scores at about 0.8, about 80% really are fraud.

- **Platt scaling** fits a small formula, p = 1 / (1 + e^-(a x margin + b)), on the validation split
  so that the model's raw score becomes a calibrated probability.
- The **Brier score** is the average squared difference between the probability and the real
  answer (0 is perfect).
- **Expected calibration error (ECE)** groups predictions into ten bins and measures the average
  gap between the stated probability and the real rate.

Calibration only holds for data that looks like the calibration data. This is why Detecto shows
the fraud probability only for short messages, where it was calibrated.

## 2.7 Combining evidence: noisy-OR

Detecto has many independent warning signs. The **noisy-OR** rule combines them: if warning sign
*i* alone would raise concern with strength e_i, the chance that *none* of them is a real warning is
(1 - e_1)(1 - e_2)..., so the combined risk is 1 - (1 - e_1)(1 - e_2)... It grows with each
independent sign but never goes above 1, and repeating the same sign does not count twice (Detecto
groups signals by finding first). **Hard-evidence floors** set a minimum for very strong evidence,
for example a listing in a phishing feed.

## 2.8 Explainable AI

Detecto uses two kinds of explanation:

- **Linear contributions**: for logistic regression, each word's contribution is its weight times
  its TF-IDF value. This is exact.
- **Occlusion**: for any model, remove one phrase at a time and see how much the fraud score drops.
  Phrases with the biggest drop are the most influential. This works for the transformer too.

## 2.9 Link and domain analysis

- **Look-alike domains** copy a brand: `paypa1.com`, `sbi-kyc-update.co`, or letters from other
  alphabets that look the same (**homoglyphs**, shown in the address bar as **punycode** `xn--...`).
- **RDAP** (the modern replacement for WHOIS) gives a domain's registration date. Very new domains
  are a weak warning sign (many honest sites are new too).
- **DNS** gives the server address, mail servers (MX), and email-protection records (SPF, DMARC).
- **TLS** certificates prove the site's identity; a broken certificate is a warning sign.
- **Threat-intelligence feeds** are public lists of known phishing and malware links.
- **Favicons** are site icons. A fake page often copies the real brand's icon; Detecto compares
  icons using a **perceptual hash** (dHash), which stays the same when an icon is resized.

## 2.10 SSRF and safe fetching

When a server visits a link supplied by a user, an attacker can supply a link to the server's own
private network (for example a cloud "metadata" address that holds secret keys). This is
**Server-Side Request Forgery (SSRF)**. Detecto blocks private, loopback, link-local and reserved
addresses, checks every redirect again, and connects only to the address it checked (to defeat
**DNS rebinding**, where a domain changes its address between the check and the visit).

## 2.11 Email authentication

**SPF** says which servers may send mail for a domain, **DKIM** signs mail cryptographically, and
**DMARC** tells receivers what to do when both fail. The receiving mail server records the results
in an `Authentication-Results` header, which Detecto reads. A missing record is not a failure; only
an explicit "fail" counts.

## 2.12 OCR and QR codes

**OCR** (optical character recognition) reads text from images. Detecto uses Tesseract or RapidOCR
(an ONNX version of PaddleOCR) after cleaning the image with OpenCV (enlarging small images,
removing noise, inverting dark-mode screenshots). **QR codes** are decoded with OpenCV; UPI QR codes
contain a payment request (`upi://pay?...`), which Detecto explains.

## 2.13 Antivirus

**ClamAV** is a free, open-source antivirus engine with a large signature database. Detecto sends
files to the ClamAV daemon (clamd) over a network socket using its `INSTREAM` command. The standard
harmless **EICAR** test file is used to check that scanning really works.

## 2.14 Related work

- Almeida, Hidalgo and Yamakami (2011) published the **UCI SMS Spam Collection**, the most used
  public SMS dataset; it labels spam, not fraud.
- Mishra and Soni (2022) published an SMS dataset that separates **smishing** (fraud) from ordinary
  spam, which Detecto uses for its fraud model.
- Devlin et al. (2019) introduced **BERT**; Sanh et al. (2019) introduced **DistilBERT**.
- Platt (1999) introduced **Platt scaling**; Guo et al. (2017) showed that modern neural networks
  are often poorly calibrated and need it.
- Commercial tools (Truecaller spam labels, Google Messages spam protection, VirusTotal) each check
  one channel and rarely explain their decision; Detecto's contribution is combining many checks in
  one explained, honest report focused on Indian scam types.

<<PAGEBREAK>>
