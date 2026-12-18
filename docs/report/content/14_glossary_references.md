# 14. Glossary, References and Appendices

## 14.1 Glossary

| Term | Simple meaning |
|---|---|
| API | A way for programs to talk to each other over HTTP |
| Calibration | Making a model's number behave like a real probability |
| CI (continuous integration) | Automatic checks and tests that run on every code change |
| ClamAV / clamd | A free antivirus engine / its background service that scans files sent to it |
| CORS | Browser rule about which websites may call an API |
| dHash | A small fingerprint of an image that stays the same when the image is resized |
| DistilBERT | A smaller, faster version of the BERT language model |
| DKIM / SPF / DMARC | Email checks: signature / allowed senders / policy when checks fail |
| DNS | The internet's address book: turns names into IP addresses |
| EICAR | A harmless standard file that every antivirus treats as a test virus |
| Ensemble | Combining several models' answers |
| F1 score | Balance of precision and recall |
| Fine-tuning | Training a pre-trained model a little more on a specific task |
| Fusion | Combining many warning signs into one verdict |
| Hard-evidence floor | A minimum risk score set by very strong evidence |
| Homoglyph / punycode | Letters that look alike from different alphabets / how such domains are written (`xn--`) |
| JWT | A signed token that proves who is signed in |
| k-anonymity | Sending only part of a hash so the server cannot learn the full value |
| Leakage | Test data that is too similar to training data, giving falsely high scores |
| Logistic regression | A model that adds up weighted features into a score and turns it into a probability |
| Magic bytes | The first bytes of a file that identify its real type |
| Masking / redaction | Hiding parts of personal data (for example most digits of a phone number) |
| MiniLM | A small transformer made by distillation; the multilingual version used here has 12 thin layers |
| Model card | A short standard summary of a model: data, settings, results and limits |
| Noisy-OR | A formula that combines independent warning signs: 1 - product of (1 - e) |
| Occlusion | Explaining a model by removing parts of the input and watching the score change |
| OCR | Reading text from images |
| ONNX / quantisation | A portable model format / storing weights as 8-bit integers to make a model smaller and faster |
| Platt scaling | Fitting a small formula that turns a model score into a calibrated probability |
| PR-AUC | Area under the precision-recall curve; a threshold-free measure for rare classes |
| PWA | Progressive Web App: a website that can be installed like an app |
| RDAP | The modern WHOIS: registration data for domains and IP addresses |
| Smishing | Phishing by SMS |
| SSRF | Tricking a server into visiting internal addresses |
| TF-IDF | Word or character counts weighted down for very common terms |
| TLS | The encryption and identity certificates behind HTTPS |
| TTL index | A database rule that deletes records after a set time |
| UPI | India's instant payment system; the UPI PIN is only needed to send money |
| Webhook | A message a server sends to your URL when something happens |
| YARA | A pattern language for describing risky files |

## 14.2 References

1. T. A. Almeida, J. M. Gómez Hidalgo, A. Yamakami. "Contributions to the Study of SMS Spam
   Filtering: New Collection and Results." ACM DocEng, 2011. (UCI SMS Spam Collection, CC BY 4.0.)
2. S. Mishra, D. Soni. "SMS Phishing Dataset for Machine Learning and Pattern Recognition." Mendeley
   Data, 2022, doi:10.17632/f45bkkt8pr.1. (CC BY 4.0.)
3. Ridham115. "Indian Scam SMS (synthetic, audited)." Hugging Face Datasets. (CC BY 4.0.)
4. carnageiron. "Scam/Spam India Dataset." Hugging Face Datasets. (Apache-2.0.)
5. J. Devlin, M.-W. Chang, K. Lee, K. Toutanova. "BERT: Pre-training of Deep Bidirectional
   Transformers for Language Understanding." NAACL, 2019.
6. V. Sanh, L. Debut, J. Chaumond, T. Wolf. "DistilBERT, a distilled version of BERT: smaller, faster,
   cheaper and lighter." 2019.
7. J. Platt. "Probabilistic Outputs for Support Vector Machines and Comparisons to Regularized
   Likelihood Methods." Advances in Large Margin Classifiers, 1999.
8. C. Guo, G. Pleiss, Y. Sun, K. Q. Weinberger. "On Calibration of Modern Neural Networks." ICML, 2017.
9. J. Davis, M. Goadrich. "The Relationship Between Precision-Recall and ROC Curves." ICML, 2006.
10. OWASP. "Server Side Request Forgery Prevention Cheat Sheet."
11. RFC 7208 (SPF), RFC 6376 (DKIM), RFC 7489 (DMARC), RFC 9083 (RDAP JSON responses).
12. ClamAV documentation: clamd protocol (INSTREAM command).
13. OpenPhish community feed; Phishing.Database (MIT); URLhaus by abuse.ch.
14. National Cyber Crime Reporting Portal, cybercrime.gov.in, and helpline 1930 (Indian Cyber Crime
    Coordination Centre, Ministry of Home Affairs).
15. S. Agarwal, A. Papasavva, G. Suarez-Tangil, M. Vasek. "Fishing for Smishing: Understanding SMS
    Phishing Infrastructure and Strategies by Mining Public User Reports." ACM IMC '25, 2025,
    doi:10.1145/3730567.3764431. Used through rasheq, "Scam Shield SMS", Hugging Face Datasets
    (CC BY 4.0; its NCSU part MIT).
16. N. Reimers, I. Gurevych. "Making Monolingual Sentence Embeddings Multilingual using Knowledge
    Distillation." EMNLP, 2020. (paraphrase-multilingual-MiniLM-L12-v2.)
17. W. Wang, F. Wei, L. Dong, H. Bao, N. Yang, M. Zhou. "MiniLM: Deep Self-Attention Distillation for
    Task-Agnostic Compression of Pre-Trained Transformers." NeurIPS, 2020.
18. M. Mitchell et al. "Model Cards for Model Reporting." ACM FAT*, 2019.

## 14.3 Appendix A: Running the project

```
# AI service (Python 3.11)
cd backend/ai-service
python -m venv .venv && .venv\Scripts\activate
pip install -r requirements-dev.txt
python training/download_data.py && python training/train_text_model.py
python training/train_fraud_model.py baseline        # or: python scripts/download_fraud_model.py
uvicorn app.main:app --port 8000

# Gateway
cd backend/gateway && npm install && npm run dev        # http://localhost:4000

# Frontend
cd frontend && npm install && npm run dev               # http://localhost:5173

# Everything in containers (antivirus optional)
docker compose up --build
docker compose --profile antivirus up --build           # with CLAMAV_HOST=clamav in .env

# Checks
node scripts/e2e-smoke.mjs                              # live smoke test
backend/ai-service/.venv/Scripts/python docs/report/build_report.py   # rebuild this report
```

## 14.4 Appendix B: Main settings

| Setting | Default | Meaning |
|---|---|---|
| `DETECTO_INTERNAL_TOKEN` / `INTERNAL_TOKEN` | (required in production) | Shared secret between gateway and AI service |
| `DETECTO_NETWORK_LOOKUPS` | true | Live DNS, RDAP, TLS and page checks |
| `DETECTO_FEEDS_ENABLED` | true | Download and match threat feeds |
| `DETECTO_CLAMAV_HOST`, `DETECTO_CLAMAV_PORT` | empty, 3310 | ClamAV daemon; off when empty |
| `DETECTO_RESULT_CACHE_TTL_S` | 1800 | Repeat-check cache time (0 turns it off) |
| `DETECTO_MAX_OCR_PAGES`, `DETECTO_OCR_TOTAL_BUDGET_S` | 3, 90 | Scanned-PDF OCR limits |
| `DETECTO_ABUSECH_AUTH_KEY`, `DETECTO_URLHAUS_EXPORT_URL` | empty | Enable URLhaus |
| `DETECTO_GOOGLE_SAFE_BROWSING_KEY`, `DETECTO_VIRUSTOTAL_KEY` | empty | Optional reputation services |
| `DETECTO_LLM_PROVIDER` | empty | Optional summary rephraser (off by default) |
| `MONGODB_URI`, `JWT_SECRET` | (required in production) | Database and session signing |
| `CORS_ORIGINS`, `PUBLIC_APP_URL` | localhost | Allowed website origin |
| `RETENTION_HOURS`, `CASE_RETENTION_DAYS` | 24, 30 | How long reports and cases are kept |

## 14.5 Appendix C: Main API endpoints

| Method and path | Purpose |
|---|---|
| `POST /api/v1/analyze` | Start a scan (text and/or files); returns a scan ID |
| `GET /api/v1/scans/:id` | Stage, progress and step note of a scan |
| `GET /api/v1/reports/:id` and `/pdf` | The report as JSON or PDF |
| `POST /api/v1/feedback` | "Was this right?" to the review queue |
| `/api/v1/cases[...]` | Investigation cases, evidence, assistant, export, complaint |
| `/api/v1/intel/...` | Feed overview, search, similarity, fraud graph |
| `GET /api/v1/domains/:domain` | Domain facts and look-alike check |
| `/api/v1/auth/...`, `/api/v1/developer/keys` | Accounts and API keys |
| `POST /api/v1/analyze/{text,url,image,qr,email,document}` | Detecto API (API key) |
| `/api/v1/admin/...` | Admin console (analyst or admin) |
| `GET /api/v1/openapi.json` | Machine-readable API description |
