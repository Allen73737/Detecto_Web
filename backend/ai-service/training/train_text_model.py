"""Train, compare and select the Detecto text classifier.

Dataset: UCI SMS Spam Collection (Almeida & Hidalgo, 2011), CC BY 4.0.
  Download: python training/download_data.py   (or see data/README.md)

Protocol (fixed before looking at results):
  1. Deduplicate exact duplicate messages (prevents train/test leakage).
  2. Stratified split 70% train / 15% validation / 15% test, seed 42.
  3. Fit each candidate on train; compare on validation by PR-AUC.
  4. Selection rule: highest validation PR-AUC; if a LINEAR model is within 0.01 of the best,
     prefer the best linear model (exact token-level explanations).
  5. Calibrate the selected model's decision scores on validation (Platt / sigmoid).
  6. Report final metrics ONCE on the untouched test split.

Outputs: models/text_model.joblib, models/text_model_meta.json, models/eval_test.jsonl,
models/reference_corpus.json, training/reports/experiments.json, training/model_cards/text-model.md
"""

import argparse
import hashlib
import json
import platform
import random
import sys
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.calibration import calibration_curve
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.svm import LinearSVC

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "raw" / "SMSSpamCollection"
MODELS = ROOT / "models"
REPORTS = ROOT / "training" / "reports"
CARDS = ROOT / "training" / "model_cards"
SEED = 42
VERSION = "text-lr-1.0.0"


def load() -> tuple[list[str], list[int]]:
    texts, labels, seen = [], [], set()
    for line in DATA.read_text(encoding="utf-8", errors="replace").splitlines():
        if "\t" not in line:
            continue
        label, text = line.split("\t", 1)
        key = text.strip().lower()
        if key in seen:
            continue
        seen.add(key)
        texts.append(text.strip())
        labels.append(1 if label == "spam" else 0)
    return texts, labels


def scores_of(clf: Any, x: Any) -> np.ndarray:
    if hasattr(clf, "predict_proba"):
        return np.asarray(clf.predict_proba(x)[:, 1])
    return np.asarray(clf.decision_function(x))


def metrics(y: np.ndarray, s: np.ndarray, threshold: float) -> dict[str, Any]:
    pred = (s >= threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    return {
        "precision": round(float(precision_score(y, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y, pred, zero_division=0)), 4),
        "pr_auc": round(float(average_precision_score(y, s)), 4),
        "roc_auc": round(float(roc_auc_score(y, s)), 4),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "threshold": threshold,
    }


def ece(y: np.ndarray, p: np.ndarray, bins: int = 10) -> float:
    edges = np.linspace(0, 1, bins + 1)
    total = 0.0
    for lo, hi in zip(edges[:-1], edges[1:], strict=True):
        mask = (p >= lo) & (p < hi if hi < 1 else p <= hi)
        if mask.any():
            total += mask.mean() * abs(p[mask].mean() - y[mask].mean())
    return round(float(total), 4)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--quick", action="store_true", help="skip slow candidates")
    args = parser.parse_args()
    if not DATA.exists():
        print(f"Dataset not found at {DATA}. Run: python training/download_data.py")
        return 1
    random.seed(SEED)
    np.random.seed(SEED)

    texts, labels = load()
    y_all = np.array(labels)
    x_tr, x_tmp, y_tr, y_tmp = train_test_split(
        texts, y_all, test_size=0.30, stratify=y_all, random_state=SEED
    )
    x_va, x_te, y_va, y_te = train_test_split(
        x_tmp, y_tmp, test_size=0.50, stratify=y_tmp, random_state=SEED
    )
    print(
        f"dedup n={len(texts)} spam={int(y_all.sum())} ({y_all.mean():.1%}); "
        f"train={len(x_tr)} val={len(x_va)} test={len(x_te)}"
    )

    vec = TfidfVectorizer(
        lowercase=True,
        ngram_range=(1, 2),
        min_df=2,
        max_features=20000,
        sublinear_tf=True,
        token_pattern=r"(?u)\b\w[\w'£$₹%.]*\b",  # noqa: S106 - regex, not a password
    )
    xtr = vec.fit_transform(x_tr)
    xva = vec.transform(x_va)
    xte = vec.transform(x_te)

    candidates: dict[str, tuple[Any, bool]] = {
        "tfidf_logreg": (
            LogisticRegression(C=10, class_weight="balanced", max_iter=2000, random_state=SEED),
            True,
        ),
        "tfidf_linear_svm": (LinearSVC(C=1.0, class_weight="balanced", random_state=SEED), True),
        "tfidf_multinomial_nb": (MultinomialNB(alpha=0.1), True),
        "tfidf_random_forest": (
            RandomForestClassifier(
                n_estimators=300, n_jobs=-1, class_weight="balanced", random_state=SEED
            ),
            False,
        ),
    }
    if not args.quick:
        candidates["tfidf_gradient_boosting"] = (
            GradientBoostingClassifier(n_estimators=150, max_depth=3, random_state=SEED),
            False,
        )

    experiments = []
    for name, (clf, linear) in candidates.items():
        t0 = time.perf_counter()
        clf.fit(xtr, y_tr)
        fit_s = time.perf_counter() - t0
        s_va = scores_of(clf, xva)
        thr = 0.5 if hasattr(clf, "predict_proba") else 0.0
        m = metrics(y_va, s_va, thr)
        experiments.append(
            {"model": name, "linear": linear, "fit_seconds": round(fit_s, 2), "validation": m}
        )
        print(f"{name:26s} val PR-AUC={m['pr_auc']:.4f} F1={m['f1']:.4f} fit={fit_s:.1f}s")

    best = max(experiments, key=lambda e: e["validation"]["pr_auc"])
    linear_best = max(
        (e for e in experiments if e["linear"]), key=lambda e: e["validation"]["pr_auc"]
    )
    chosen = (
        linear_best
        if best["validation"]["pr_auc"] - linear_best["validation"]["pr_auc"] <= 0.01
        else best
    )
    print(f"best={best['model']} chosen={chosen['model']}")
    clf = candidates[chosen["model"]][0]

    # Calibrate decision scores on validation (Platt scaling).
    calibrator = None
    if hasattr(clf, "decision_function"):
        calibrator = LogisticRegression(random_state=SEED)
        calibrator.fit(np.asarray(clf.decision_function(xva)).reshape(-1, 1), y_va)

    def calibrated(x: Any) -> np.ndarray:
        if calibrator is not None:
            return np.asarray(
                calibrator.predict_proba(np.asarray(clf.decision_function(x)).reshape(-1, 1))[:, 1]
            )
        return np.asarray(clf.predict_proba(x)[:, 1])

    p_te = calibrated(xte)
    test = metrics(y_te, p_te, 0.5)
    frac_pos, mean_pred = calibration_curve(y_te, p_te, n_bins=10, strategy="quantile")
    test["brier"] = round(float(brier_score_loss(y_te, p_te)), 4)
    test["ece"] = ece(y_te, p_te)
    test["calibration_curve"] = [
        {"mean_predicted": round(float(a), 4), "fraction_positive": round(float(b), 4)}
        for a, b in zip(mean_pred, frac_pos, strict=True)
    ]
    # Latency on CPU
    t0 = time.perf_counter()
    for t in x_te[:500]:
        calibrated(vec.transform([t]))
    latency_ms = (time.perf_counter() - t0) / min(500, len(x_te)) * 1000

    MODELS.mkdir(parents=True, exist_ok=True)
    art = MODELS / "text_model.joblib"
    joblib.dump({"vectorizer": vec, "clf": clf, "calibrator": calibrator}, art)
    sha = hashlib.sha256(art.read_bytes()).hexdigest()
    hardware = {
        "platform": platform.platform(),
        "processor": platform.processor(),
        "python": sys.version.split()[0],
    }
    meta = {
        "version": VERSION,
        "model": chosen["model"],
        "sha256": sha,
        "trained_at": datetime.now(UTC).isoformat(),
        "dataset": {
            "name": "UCI SMS Spam Collection",
            "licence": "CC BY 4.0",
            "url": "https://archive.ics.uci.edu/dataset/228/sms+spam+collection",
            "n_after_dedup": len(texts),
            "spam": int(y_all.sum()),
            "ham": int(len(texts) - y_all.sum()),
            "splits": {"train": len(x_tr), "validation": len(x_va), "test": len(x_te)},
        },
        "selection_rule": "max validation PR-AUC; prefer linear if within 0.01",
        "test_metrics": test,
        "latency_ms_per_message": round(latency_ms, 3),
        "hardware": hardware,
        "calibration": "Platt scaling on validation split",
        "label_semantics": "spam vs ham SMS; NOT a fraud label",
    }
    (MODELS / "text_model_meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    with (MODELS / "eval_test.jsonl").open("w", encoding="utf-8") as f:
        for t, yv in zip(x_te, y_te, strict=True):
            f.write(json.dumps({"text": t, "label": int(yv)}) + "\n")
    spam_train = [t for t, yv in zip(x_tr, y_tr, strict=True) if yv == 1]
    (MODELS / "reference_corpus.json").write_text(
        json.dumps(
            {
                "source": "UCI SMS Spam Collection (CC BY 4.0), spam messages from the training split",
                "items": spam_train,
            },
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "experiments.json").write_text(
        json.dumps(
            {
                "generated_at": meta["trained_at"],
                "dataset": meta["dataset"],
                "hardware": hardware,
                "candidates": experiments,
                "best_by_pr_auc": best["model"],
                "chosen": chosen["model"],
                "chosen_test_metrics": test,
                "not_evaluated": [
                    {
                        "model": "fine-tuned DistilBERT",
                        "reason": "requires PyTorch + GPU-scale compute; not run on the "
                        "development CPU. Planned.",
                    },
                    {
                        "model": "XGBoost",
                        "reason": "sklearn GradientBoostingClassifier "
                        "used as the boosted-tree baseline "
                        "instead (no extra dependency).",
                    },
                ],
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    write_card(meta, experiments)
    print(json.dumps(test, indent=2))
    return 0


def write_card(meta: dict[str, Any], experiments: list[dict[str, Any]]) -> None:
    t = meta["test_metrics"]
    cm = t["confusion_matrix"]
    rows = "\n".join(
        f"| {e['model']} | {'yes' if e['linear'] else 'no'} | {e['validation']['precision']} | "
        f"{e['validation']['recall']} | {e['validation']['f1']} | {e['validation']['pr_auc']} | "
        f"{e['fit_seconds']} |"
        for e in experiments
    )
    d = meta["dataset"]
    CARDS.mkdir(parents=True, exist_ok=True)
    (CARDS / "text-model.md").write_text(
        f"""# Model card: Detecto text classifier ({meta['version']})

_Generated by `training/train_text_model.py` on {meta['trained_at']}. Numbers below are measured,
not estimated._

## What it is
TF-IDF (word 1–2 grams, sublinear TF) + **{meta['model']}**, with Platt-scaling calibration fitted
on the validation split. It produces a *spam-likeness score* used as ONE input to Detecto's
fusion engine, next to the rule layer, URL analysis and threat intelligence.

## Training data
- {d['name']} ({d['licence']}), {d['url']}
- After exact-duplicate removal: **{d['n_after_dedup']}** messages, **{d['spam']} spam** /
  **{d['ham']} ham** (imbalanced, ~{d['spam'] / d['n_after_dedup']:.0%} spam).
- Splits (stratified, seed 42): train {d['splits']['train']}, validation
  {d['splits']['validation']}, test {d['splits']['test']}.

## Candidate comparison (validation split)
| Model | Linear | Precision | Recall | F1 | PR-AUC | Fit (s) |
|---|---|---|---|---|---|---|
{rows}

Selection rule (fixed in advance): {meta['selection_rule']}.
Not evaluated: fine-tuned DistilBERT (needs PyTorch/GPU-scale compute; planned), XGBoost
(replaced by sklearn gradient boosting to avoid an extra dependency).

## Test-set results (held out, evaluated once)
| Metric | Value |
|---|---|
| Precision | {t['precision']} |
| Recall | {t['recall']} |
| F1 | {t['f1']} |
| PR-AUC | {t['pr_auc']} |
| ROC-AUC | {t['roc_auc']} |
| Brier score | {t['brier']} |
| Expected calibration error (10 bins) | {t['ece']} |

Confusion matrix at threshold 0.5: TN={cm['tn']}, FP={cm['fp']}, FN={cm['fn']}, TP={cm['tp']}.

Latency: {meta['latency_ms_per_message']} ms per message (single-threaded, CPU) on
`{meta['hardware']['platform']}` / `{meta['hardware']['processor']}`.

## Limitations (read before trusting it)
- **The label is spam vs ham, not fraud.** Much spam is marketing, not a scam. Therefore Detecto
  NEVER reports this score as `fraudProbability` (which stays null) — it is a model inference.
- The data is English SMS collected around 2011–2012, mostly UK/Singapore. Indian UPI, KYC, task
  and digital-arrest scams are under-represented; the rule layer covers those patterns.
- Small dataset (~{d['n_after_dedup']} messages); metrics on a different distribution will be
  lower. No multilingual evaluation was done.
- Calibration is only valid on data resembling the validation split.

## Explainability
Linear model: each token's contribution is `coef × tfidf` (exact additive log-odds contribution,
equivalent to Linear SHAP with a zero baseline). Shown as highlighted spans in reports.
""",
        encoding="utf-8",
    )


if __name__ == "__main__":
    raise SystemExit(main())
