# Training data for the fraud model

Redistributed under their licences. The first two files are unchanged except for their names.

| File | Source | Authors | Licence |
|---|---|---|---|
| `smishing_5971.csv` | [SMS Phishing Dataset for Machine Learning and Pattern Recognition](https://data.mendeley.com/datasets/f45bkkt8pr/1), doi:10.17632/f45bkkt8pr.1 | Sandhya Mishra, Devpriya Soni (2022) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `india_synthetic_audited.csv` | [Indian Scam SMS (synthetic, audited)](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited) | Ridham115 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `india_adverts.csv` | 165 adverts and notices from Airtel, Vi, Shoppers Stop and Lenskart, from [scam-ham-india](https://huggingface.co/datasets/carnageiron/scam-ham-india) | carnageiron | Apache-2.0 |
| `scamshield_real_sms.csv` | Real SMS rows of [Scam Shield SMS](https://huggingface.co/datasets/rasheq/scam-shield-sms), which gathers the IMC 2025 smishing study (Agarwal, Papasavva, Suarez-Tangil & Vasek, doi:10.1145/3730567.3764431) and NCSU releases | rasheq (compiler); original authors as above | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (NCSU part MIT) |

Changes to the third file: filtered to those four brands, look-alikes of the evaluation set removed,
full mobile numbers replaced with 9000000000, all labelled 0 (not fraud).
Changes to the fourth file: only rows with `origin=real`, `channel=sms` and source `imc2025` or
`ncsu` were kept (10,481 of 48,382). Its emails, its written/translated rows and its copy of the
Mendeley data were left out. The text is unchanged; the dataset's own `<PHONE_NUMBER>`, `<URL>`
etc. placeholders are turned into ordinary text when loading. Its `test` split is used **only**
for testing (near-copies of training messages removed); at most 2,500 of its training-split scams
go into fraud training, and at most 600 per scam type into the scam-type model.

How they are cleaned, labelled and split: `training/fraud_data.py`. The second file was written by
language models and then audited; it is **not** real traffic.

## Looked at and rejected
| Dataset | Why |
|---|---|
| Nithingayakwad/Indian_Cyber_Scam_PhoneCall_Hinglish_Dataset | 10,000 rows but only 743 distinct messages (digits masked): templates repeated, so scores would be falsely high |
| sidzzz07/scamshield-dataset | Labels ordinary telemarketing as "scam" |
| carnageiron/scam-ham-india (as training data) | `spam` mixes adverts and scams; a relabelled sample is used for testing only (`training/eval/`) |

## Scam-type dataset made for this project
`scam_types_authored.txt`: 160 scam messages in 10 types (16 each) that no public dataset covers:
UPI, investment, task scams, impersonation / digital arrest, extortion, tech support, romance,
marketplace, money mule and crypto. Written by an AI assistant (Claude) for Detecto in December 2026 and
released with the project (MIT). They are **invented examples, not real messages**, and have not been
reviewed by a second person, so scores measured on them are optimistic.

`honest_lookalikes_authored.txt`: 100 honest messages on the same ten topics (a real UPI receipt, a real
technician visit...), written the same way, so the fraud model learns the difference between a scam and
a topic.

## Downloaded at training time (not stored here)
| Data | Use | Licence |
|---|---|---|
| [Web page phishing detection](https://data.mendeley.com/datasets/c2gw7fy2j4/3) (Hannousse & Yahiouche, 2021), from the `pirocheto/phishing-url` mirror | Link model | CC BY 4.0 |
| [Phishing Email Curated Datasets](https://doi.org/10.5281/zenodo.8339691) (Champa, Rabbi & Zibran, 2024) | Email model | CC BY 4.0 |
| [EMSCAD fake job postings](https://huggingface.co/datasets/victor/real-or-fake-fake-jobposting-prediction) (University of the Aegean) | Job-advert model | CC0 |
| [Phishing.Database](https://github.com/Phishing-Database/Phishing.Database) | Testing the link model on current phishing links | MIT |

## Honest-link dataset made for this project
`honest_urls.csv`: genuine pages of 148 reputable sites (banks, government, shops, universities,
news), about two thirds of them login, account or payment pages. Collected by `build_honest_urls.py`
from the open [Common Crawl](https://commoncrawl.org/terms-of-use) index (CC-MAIN-2026-43). Addresses
only, no page content; links with email addresses, long queries or session IDs were left out. It
exists because the first link model flagged 39% of genuine bank and government pages.
