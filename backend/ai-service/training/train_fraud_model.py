"""Train the calibrated fraud model.

  python training/train_fraud_model.py baseline       # TF-IDF + logistic regression, ~1 min, CPU
  python training/train_fraud_model.py transformers   # fine-tune DistilBERT (needs PyTorch)

Protocol (fixed before looking at any result):
  1. Data and grouped 70/15/15 split from training/fraud_data.py.
  2. Fit on train. Transformers keep the epoch with the best validation PR-AUC.
  3. Export transformers to ONNX and quantise to int8. All numbers are measured on that int8 file,
     because it is what ships.
  4. Calibrate on validation: p = sigmoid(a * margin + b) (Platt scaling).
  5. Choose the candidate with the highest validation PR-AUC.
  6. Report on the untouched test split, and on the separate Indian set (never trained on).
"""

import hashlib
import json
import platform
import random
import sys
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fraud_data  # noqa: E402
import model_info  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / "models"
REPORTS = ROOT / "training" / "reports"
SEED = 42
MAX_TOKENS = 128
THRESHOLD = 0.5
BASELINE_VERSION = "fraud-lr-1.2.0"
TRANSFORMERS = {
    "distilbert": ("distilbert-base-uncased", "fraud-distilbert-1.2.0"),
    "distilmbert": ("distilbert-base-multilingual-cased", "fraud-distilmbert-1.2.0"),
    # Added in v5 to strengthen, not replace: a multilingual sentence encoder (12 layers, 384 wide)
    "minilm": ("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2", "fraud-minilm-1.2.0"),
}
ENSEMBLE_VERSION = "1.2.0"
_real_cache: dict[int, list[dict[str, Any]]] = {}
Margins = Callable[[list[str]], np.ndarray]


def sigmoid(x: np.ndarray) -> np.ndarray:
    return np.asarray(1 / (1 + np.exp(-np.clip(x, -60, 60))))


def ece(y: np.ndarray, p: np.ndarray, bins: int = 10) -> float:
    """Expected calibration error: average gap between stated probability and actual rate."""
    idx = np.minimum((p * bins).astype(int), bins - 1)
    gaps = [
        (idx == b).mean() * abs(p[idx == b].mean() - y[idx == b].mean())
        for b in range(bins)
        if (idx == b).any()
    ]
    return float(sum(gaps))


def metrics(y: np.ndarray, p: np.ndarray) -> dict[str, Any]:
    from sklearn.metrics import (
        average_precision_score,
        brier_score_loss,
        confusion_matrix,
        f1_score,
        precision_score,
        recall_score,
        roc_auc_score,
    )

    pred = (p >= THRESHOLD).astype(int)
    tn, fp, fn, tp = (int(v) for v in confusion_matrix(y, pred, labels=[0, 1]).ravel())
    edges = np.linspace(0, 1, 11)
    curve = [
        {
            "from": round(float(lo), 1),
            "to": round(float(hi), 1),
            "n": int(m.sum()),
            "mean_predicted": round(float(p[m].mean()), 4),
            "actual_rate": round(float(y[m].mean()), 4),
        }
        for lo, hi in zip(edges[:-1], edges[1:], strict=True)
        if (m := (p >= lo) & ((p < hi) | (hi == 1))).any()
    ]
    return {
        "n": len(y),
        "fraud": int(y.sum()),
        "precision": round(float(precision_score(y, pred, zero_division=0)), 4),
        "recall": round(float(recall_score(y, pred, zero_division=0)), 4),
        "f1": round(float(f1_score(y, pred, zero_division=0)), 4),
        "accuracy": round((tp + tn) / len(y), 4),
        "pr_auc": round(float(average_precision_score(y, p)), 4),
        "roc_auc": round(float(roc_auc_score(y, p)), 4),
        "brier": round(float(brier_score_loss(y, p)), 4),
        "ece": round(ece(y, p), 4),
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "calibration_curve": curve,
    }


def false_alarm_rate(p: np.ndarray) -> dict[str, Any]:
    return {
        "n": len(p),
        "flagged": int((p >= THRESHOLD).sum()),
        "rate": round(float((p >= THRESHOLD).mean()), 4),
    }


def evaluate(
    margins: Margins, rows: list[dict[str, Any]], sp: dict[str, list[int]]
) -> dict[str, Any]:
    """Calibrate on validation, then measure everything on validation, test and the Indian set."""
    from sklearn.linear_model import LogisticRegression

    def part(name: str) -> tuple[list[str], np.ndarray]:
        return [rows[i]["text"] for i in sp[name]], np.array([rows[i]["label"] for i in sp[name]])

    x_va, y_va = part("validation")
    x_te, y_te = part("test")
    m_va = margins(x_va)
    platt = LogisticRegression(C=1e6).fit(m_va.reshape(-1, 1), y_va)
    a, b = float(platt.coef_[0, 0]), float(platt.intercept_[0])
    started = time.perf_counter()
    p_te = sigmoid(a * margins(x_te) + b)
    batch_ms = (time.perf_counter() - started) / len(x_te) * 1000
    single = []
    for t in x_te[:60]:
        s = time.perf_counter()
        margins([t])
        single.append((time.perf_counter() - s) * 1000)
    test_rows = [rows[i] for i in sp["test"]]
    by_source = {
        src: metrics(y_te[mask], p_te[mask])
        for src in ("smishing_5971", "india_synthetic", "scamshield_real", "detecto_authored")
        if (mask := np.array([r["source"] == src for r in test_rows])).any()
    }
    spam = np.array([r["origin"] == "spam" for r in test_rows])
    ham = np.array([r["origin"] == "ham" for r in test_rows])
    india = fraud_data.load_eval()
    y_in = np.array([r["label"] for r in india])
    p_in = sigmoid(a * margins([r["text"] for r in india]) + b)
    kinds = np.array([r["kind"] for r in india])
    if (
        id(rows) not in _real_cache
    ):  # independent real test: near-copies of ANY training row removed
        _real_cache[id(rows)] = fraud_data.load_real_test([r["text"] for r in rows])
    real = _real_cache[id(rows)]
    y_re = np.array([r["label"] for r in real])
    p_re = sigmoid(a * margins([r["text"] for r in real]) + b)
    k_re = np.array([r["kind"] for r in real])
    fam = np.array([r["family"] for r in real])
    scam = k_re == "scam"
    for part_metrics in by_source.values():
        part_metrics.pop("calibration_curve")
    return {
        "calibration": {"method": "Platt scaling on the validation split", "a": a, "b": b},
        "validation": metrics(y_va, sigmoid(a * m_va + b)),
        "test": metrics(y_te, p_te),
        "test_by_source": by_source,
        "test_false_alarms": {
            "adverts (spam)": false_alarm_rate(p_te[spam]),
            "chat (ham)": false_alarm_rate(p_te[ham]),
        },
        "india": metrics(y_in, p_in),
        "india_by_kind": {
            k: false_alarm_rate(p_in[kinds == k]) for k in sorted({str(v) for v in kinds})
        },
        "real_test": metrics(y_re, p_re),
        "real_test_by_kind": {
            k: false_alarm_rate(p_re[k_re == k]) for k in sorted({str(v) for v in k_re})
        },
        "real_test_scams_caught_by_family": {
            f: false_alarm_rate(p_re[scam & (fam == f)])
            for f in sorted({str(v) for v in fam[scam]})
            if (scam & (fam == f)).sum() >= 10
        },
        "latency_ms": {
            "single_median": round(float(np.median(single)), 2),
            "per_message_in_batch": round(batch_ms, 2),
        },
    }


def hardware() -> dict[str, str]:
    return {"platform": platform.platform(), "python": sys.version.split()[0]}


def base_meta(
    version: str, name: str, result: dict[str, Any], data: dict[str, Any]
) -> dict[str, Any]:
    return {
        "version": version,
        "model": name,
        "label_semantics": "1 = fraud (smishing/scam), 0 = everything else, adverts included",
        "trained_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "hardware": hardware(),
        "data": data,
        **result,
    }


# ------------------------------------------------------------------------------------ baseline


def run_baseline() -> None:
    import joblib
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline, make_union

    rows = fraud_data.load()
    sp = fraud_data.splits(rows)
    model = make_pipeline(
        make_union(
            TfidfVectorizer(ngram_range=(1, 2), min_df=2, max_features=20_000, sublinear_tf=True),
            TfidfVectorizer(
                analyzer="char_wb",
                ngram_range=(3, 5),
                min_df=3,
                max_features=30_000,
                sublinear_tf=True,
                dtype=np.float32,
            ),
        ),
        LogisticRegression(C=10, max_iter=2000, random_state=SEED),
    )
    started = time.perf_counter()
    model.fit([rows[i]["text"] for i in sp["train"]], [rows[i]["label"] for i in sp["train"]])
    fit_s = round(time.perf_counter() - started, 1)
    result = evaluate(lambda t: np.asarray(model.decision_function(t)), rows, sp)
    MODELS.mkdir(parents=True, exist_ok=True)
    art = MODELS / "fraud_baseline.joblib"
    joblib.dump(model, art, compress=3)
    meta = base_meta(
        BASELINE_VERSION,
        "TF-IDF (word 1-2 + character 3-5 grams) + logistic regression",
        result,
        fraud_data.describe(rows, sp),
    )
    meta |= {
        "fit_seconds": fit_s,
        "components": model_info.describe(model),
        "sha256": hashlib.sha256(art.read_bytes()).hexdigest(),
    }
    text = json.dumps(meta, indent=2)
    (MODELS / "fraud_baseline_meta.json").write_text(text, encoding="utf-8")
    REPORTS.mkdir(parents=True, exist_ok=True)
    (REPORTS / "fraud_baseline.json").write_text(text + "\n", encoding="utf-8")
    summary(meta)


# --------------------------------------------------------------------------------- transformers


def onnx_margins(folder: Path) -> Margins:
    """Margins from the shipped int8 ONNX file, using the same code path as the service."""
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tok = Tokenizer.from_file(str(folder / "tokenizer.json"))
    tok.enable_truncation(MAX_TOKENS)
    tok.enable_padding()
    sess = ort.InferenceSession(str(folder / "model.onnx"), providers=["CPUExecutionProvider"])

    def run(texts: list[str]) -> np.ndarray:
        out = []
        for i in range(0, len(texts), 16):
            enc = tok.encode_batch(texts[i : i + 16])
            logits = sess.run(
                None,
                {
                    "input_ids": np.array([e.ids for e in enc], dtype=np.int64),
                    "attention_mask": np.array([e.attention_mask for e in enc], dtype=np.int64),
                },
            )[0]
            out.append(logits[:, 1] - logits[:, 0])
        return np.concatenate(out)

    return run


def fine_tune(
    base: str, rows: list[dict[str, Any]], sp: dict[str, list[int]], out: Path
) -> dict[str, Any]:
    import torch
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from sklearn.metrics import average_precision_score
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    tok = AutoTokenizer.from_pretrained(base)
    net = AutoModelForSequenceClassification.from_pretrained(base, num_labels=2)

    def batches(idx: list[int], size: int) -> Any:
        for i in range(0, len(idx), size):
            part = idx[i : i + size]
            enc = tok(
                [rows[j]["text"] for j in part],
                truncation=True,
                max_length=MAX_TOKENS,
                padding=True,
                return_tensors="pt",
            )
            yield (
                enc["input_ids"],
                enc["attention_mask"],
                torch.tensor([rows[j]["label"] for j in part]),
            )

    epochs, size = 3, 16
    steps = epochs * -(-len(sp["train"]) // size)
    warm = steps // 10
    opt = torch.optim.AdamW(net.parameters(), lr=3e-5, weight_decay=0.01)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: min((s + 1) / warm, max(0.0, (steps - s) / (steps - warm)))
    )
    history, best, best_state = [], -1.0, None
    y_va = np.array([rows[i]["label"] for i in sp["validation"]])
    started = time.perf_counter()
    for epoch in range(epochs):
        net.train()
        order = [sp["train"][int(i)] for i in torch.randperm(len(sp["train"]))]
        total = 0.0
        for ids, mask, y in batches(order, size):
            loss = torch.nn.functional.cross_entropy(net(ids, attention_mask=mask).logits, y)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(net.parameters(), 1.0)
            opt.step()
            sched.step()
            opt.zero_grad()
            total += float(loss) * len(y)
        net.eval()
        with torch.no_grad():
            m = np.concatenate(
                [
                    (lg[:, 1] - lg[:, 0]).numpy()
                    for ids, mask, _ in batches(sp["validation"], 32)
                    for lg in [net(ids, attention_mask=mask).logits]
                ]
            )
        ap = float(average_precision_score(y_va, m))
        history.append(
            {
                "epoch": epoch + 1,
                "train_loss": round(total / len(order), 4),
                "validation_pr_auc": round(ap, 4),
            }
        )
        print(base, history[-1], f"{time.perf_counter() - started:.0f}s", flush=True)
        if ap > best:
            best = ap
            best_state = {k: v.detach().clone() for k, v in net.state_dict().items()}
    assert best_state is not None  # noqa: S101
    net.load_state_dict(best_state)
    net.eval()
    train_s = round(time.perf_counter() - started)

    class Wrap(torch.nn.Module):
        def __init__(self, inner: Any) -> None:
            super().__init__()
            self.inner = inner

        def forward(self, input_ids: Any, attention_mask: Any) -> Any:
            return self.inner(input_ids=input_ids, attention_mask=attention_mask).logits

    out.mkdir(parents=True, exist_ok=True)
    tok.backend_tokenizer.save(str(out / "tokenizer.json"))
    enc = tok(["hello world", "share the otp now please"], padding=True, return_tensors="pt")
    fp32 = out / "fp32.onnx"
    torch.onnx.export(
        Wrap(net),
        (enc["input_ids"], enc["attention_mask"]),
        str(fp32),
        input_names=["input_ids", "attention_mask"],
        output_names=["logits"],
        dynamic_axes={
            "input_ids": {0: "batch", 1: "tokens"},
            "attention_mask": {0: "batch", 1: "tokens"},
            "logits": {0: "batch"},
        },
        opset_version=17,
        dynamo=False,
    )
    quantize_dynamic(str(fp32), str(out / "model.onnx"), weight_type=QuantType.QInt8)
    fp32.unlink()
    return {
        "base_model": base,
        "parameters": int(sum(p.numel() for p in net.parameters())),
        "training": {
            "epochs": epochs,
            "batch_size": size,
            "learning_rate": 3e-5,
            "optimiser": "AdamW, weight decay 0.01, linear warm-up then decay",
            "max_tokens": MAX_TOKENS,
            "seconds": train_s,
            "history": history,
        },
    }


def run_transformers(out_root: Path) -> None:
    rows = fraud_data.load()
    sp = fraud_data.splits(rows)
    data = fraud_data.describe(rows, sp)
    metas: dict[str, dict[str, Any]] = {}
    for key, (base, version) in TRANSFORMERS.items():
        folder = out_root / key
        info = fine_tune(base, rows, sp, folder)
        result = evaluate(onnx_margins(folder), rows, sp)
        model = folder / "model.onnx"
        meta = base_meta(version, f"{base}, fine-tuned, int8 ONNX", result, data) | info
        meta |= {
            "size_mb": round(model.stat().st_size / 1e6, 1),
            "sha256": hashlib.sha256(model.read_bytes()).hexdigest(),
            "tokenizer_sha256": hashlib.sha256(
                (folder / "tokenizer.json").read_bytes()
            ).hexdigest(),
        }
        (folder / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
        metas[key] = meta
        summary(meta)
    chosen = max(metas, key=lambda k: metas[k]["validation"]["pr_auc"])
    report = {"chosen": chosen, "rule": "highest validation PR-AUC", "candidates": metas}
    (out_root / "fraud_transformers.json").write_text(json.dumps(report, indent=2) + "\n", "utf-8")
    print("chosen:", chosen)


# ------------------------------------------------------------------- selection and the bundle


def run_select(out_root: Path) -> None:
    """Compare every candidate by ONE rule and package the winner as the shipped bundle.

    Candidates: the baseline, each fine-tuned transformer, and two equal-weight ensembles: the
    baseline + the best transformer, and the baseline + the two best transformers. An ensemble
    averages its members' calibrated log-odds; the weights are fixed, not tuned, so the
    validation split is not over-used. Rule (fixed before training): highest validation PR-AUC.
    """
    import shutil

    import joblib

    rows = fraud_data.load()
    sp = fraud_data.splits(rows)
    base_meta_ = json.loads((MODELS / "fraud_baseline_meta.json").read_text(encoding="utf-8"))
    report = json.loads((out_root / "fraud_transformers.json").read_text(encoding="utf-8"))
    tfs = report["candidates"]
    ranked = sorted(tfs, key=lambda k: -tfs[k]["validation"]["pr_auc"])
    pipe = joblib.load(MODELS / "fraud_baseline.joblib")
    fns: dict[str, Margins] = {"baseline": lambda t: np.asarray(pipe.decision_function(t))}
    cals = {"baseline": base_meta_["calibration"]}
    for k in ranked[:2]:
        fns[k] = onnx_margins(out_root / k)
        cals[k] = tfs[k]["calibration"]

    def ensemble_of(keys: list[str]) -> Margins:
        def run(texts: list[str]) -> np.ndarray:
            return np.asarray(
                sum(cals[k]["a"] * fns[k](texts) + cals[k]["b"] for k in keys) / len(keys)
            )

        return run

    candidates: dict[str, dict[str, Any]] = {"baseline": base_meta_, **tfs}
    members_of: dict[str, list[str]] = {"baseline": ["baseline"], **{k: [k] for k in tfs}}
    for name, keys in (
        ("ensemble", ["baseline", ranked[0]]),
        ("ensemble3", ["baseline", *ranked[:2]]),
    ):
        ens = base_meta(
            f"fraud-ensemble-{'-'.join(keys[1:])}-{ENSEMBLE_VERSION}",
            "Ensemble: TF-IDF logistic regression + "
            + " + ".join(keys[1:])
            + " (equal weights on calibrated log-odds)",
            evaluate(ensemble_of(keys), rows, sp),
            fraud_data.describe(rows, sp),
        )
        summary(ens)
        candidates[name], members_of[name] = ens, keys
    chosen = max(candidates, key=lambda k: candidates[k]["validation"]["pr_auc"])
    print("chosen overall:", chosen)

    bundle = out_root / "bundle"
    shutil.rmtree(bundle, ignore_errors=True)
    bundle.mkdir(parents=True)
    meta = dict(candidates[chosen])
    members = []
    for k in members_of[chosen]:
        if k == "baseline":
            shutil.copy(MODELS / "fraud_baseline.joblib", bundle / "baseline.joblib")
            members.append(
                {
                    "name": "baseline",
                    "model": base_meta_["model"],
                    "version": base_meta_["version"],
                    "type": "joblib",
                    "file": "baseline.joblib",
                    "sha256": base_meta_["sha256"],
                    "calibration": base_meta_["calibration"],
                }
            )
            continue
        (bundle / k).mkdir()
        for f in ("model.onnx", "tokenizer.json"):
            shutil.copy(out_root / k / f, bundle / k / f)
        members.append(
            {
                "name": k,
                "model": tfs[k]["base_model"],
                "version": tfs[k]["version"],
                "type": "onnx",
                "file": f"{k}/model.onnx",
                "sha256": tfs[k]["sha256"],
                "tokenizer": f"{k}/tokenizer.json",
                "tokenizer_sha256": tfs[k]["tokenizer_sha256"],
                "calibration": tfs[k]["calibration"],
            }
        )
    meta["members"] = members
    meta["kind"] = (
        "baseline" if chosen == "baseline" else "ensemble" if len(members) > 1 else "transformer"
    )
    (bundle / "meta.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    parts = ("validation", "test", "india", "real_test")
    comparison = {
        "rule": "highest validation PR-AUC across all candidates (fixed before training)",
        "chosen": chosen,
        "candidates": {
            k: {
                "version": v["version"],
                "model": v["model"],
                "members": members_of[k],
                **{
                    part: {m: v[part][m] for m in ("precision", "recall", "f1", "pr_auc", "brier")}
                    for part in parts
                },
                "india_by_kind": v["india_by_kind"],
                "real_test_by_kind": v["real_test_by_kind"],
                "latency_ms": v["latency_ms"],
                "size_mb": v.get("size_mb"),
            }
            for k, v in candidates.items()
        },
    }
    (out_root / "fraud_selection.json").write_text(json.dumps(comparison, indent=2) + "\n", "utf-8")


def summary(meta: dict[str, Any]) -> None:
    keys = ("precision", "recall", "f1", "pr_auc", "brier", "ece")
    print(f"\n== {meta['version']} ({meta['model']})")
    for name in ("validation", "test", "india", "real_test"):
        print(f"  {name:10s}", {k: meta[name][k] for k in keys}, meta[name]["confusion_matrix"])
    for src, m in meta["test_by_source"].items():
        print(f"  test/{src}", {k: m[k] for k in keys})
    print("  false alarms", meta["test_false_alarms"], "\n  india", meta["india_by_kind"])
    print("  real test by kind", meta["real_test_by_kind"])
    print("  calibration", meta["calibration"], "latency", meta["latency_ms"], flush=True)


if __name__ == "__main__":
    mode = sys.argv[1] if len(sys.argv) > 1 else "baseline"
    if mode == "baseline":
        run_baseline()
    elif mode == "transformers":
        run_transformers(Path(sys.argv[2]) if len(sys.argv) > 2 else MODELS / "fraud_transformers")
    elif mode == "select":
        run_select(Path(sys.argv[2]) if len(sys.argv) > 2 else MODELS / "fraud_transformers")
    else:
        raise SystemExit("usage: train_fraud_model.py baseline | transformers OUT | select OUT")
