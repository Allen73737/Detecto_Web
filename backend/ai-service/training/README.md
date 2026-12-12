# Training

| Model | Label | Script | Where it runs |
|---|---|---|---|
| Spam model (explainable highlights) | spam vs ham | `download_data.py`, `train_text_model.py` | laptop, Docker build, CI |
| Fraud baseline (TF-IDF + logistic regression) | fraud vs not fraud | `train_fraud_model.py baseline` | laptop, Docker build, CI |
| Fraud transformer (fine-tuned DistilBERT) | fraud vs not fraud | `train_fraud_model.py transformers` | GitHub Actions (`train-fraud-model.yml`) |

- Data, licences and rejected datasets: `datasets/README.md`. Cleaning and splits: `fraud_data.py`.
- The separate Indian test set: `eval/README.md`.
- Measured results: `reports/`.
