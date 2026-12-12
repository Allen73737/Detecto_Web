# Training data for the fraud model

Redistributed under their licences. The first two files are unchanged except for their names.

| File | Source | Authors | Licence |
|---|---|---|---|
| `smishing_5971.csv` | [SMS Phishing Dataset for Machine Learning and Pattern Recognition](https://data.mendeley.com/datasets/f45bkkt8pr/1), doi:10.17632/f45bkkt8pr.1 | Sandhya Mishra, Devpriya Soni (2022) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `india_synthetic_audited.csv` | [Indian Scam SMS (synthetic, audited)](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited) | Ridham115 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `india_adverts.csv` | 165 adverts and notices from Airtel, Vi, Shoppers Stop and Lenskart, from [scam-ham-india](https://huggingface.co/datasets/carnageiron/scam-ham-india) | carnageiron | Apache-2.0 |

Changes to the third file: filtered to those four brands, look-alikes of the evaluation set removed,
full mobile numbers replaced with 9000000000, all labelled 0 (not fraud).

How they are cleaned, labelled and split: `training/fraud_data.py`. The second file was written by
language models and then audited; it is **not** real traffic.

## Looked at and rejected
| Dataset | Why |
|---|---|
| Nithingayakwad/Indian_Cyber_Scam_PhoneCall_Hinglish_Dataset | 10,000 rows but only 743 distinct messages (digits masked): templates repeated, so scores would be falsely high |
| sidzzz07/scamshield-dataset | Labels ordinary telemarketing as "scam" |
| carnageiron/scam-ham-india (as training data) | `spam` mixes adverts and scams; a relabelled sample is used for testing only (`training/eval/`) |
