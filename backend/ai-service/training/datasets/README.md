# Training data for the fraud model

Redistributed under their licences (CC BY 4.0), unchanged except for the file names.

| File | Source | Authors | Licence |
|---|---|---|---|
| `smishing_5971.csv` | [SMS Phishing Dataset for Machine Learning and Pattern Recognition](https://data.mendeley.com/datasets/f45bkkt8pr/1), doi:10.17632/f45bkkt8pr.1 | Sandhya Mishra, Devpriya Soni (2022) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `india_synthetic_audited.csv` | [Indian Scam SMS (synthetic, audited)](https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited) | Ridham115 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

How they are cleaned, labelled and split: `training/fraud_data.py`. The second file was written by
language models and then audited; it is **not** real traffic.

## Looked at and rejected
| Dataset | Why |
|---|---|
| Nithingayakwad/Indian_Cyber_Scam_PhoneCall_Hinglish_Dataset | 10,000 rows but only 743 distinct messages (digits masked): templates repeated, so scores would be falsely high |
| sidzzz07/scamshield-dataset | Labels ordinary telemarketing as "scam" |
| carnageiron/scam-ham-india (as training data) | `spam` mixes adverts and scams; a relabelled sample is used for testing only (`training/eval/`) |
