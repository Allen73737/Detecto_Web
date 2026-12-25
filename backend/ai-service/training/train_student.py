"""Knowledge distillation: a small fraud model that runs inside the browser.

The shipped ensemble (TF-IDF + DistilBERT + MiniLM, ~123 MB) is too big for a web page or a
browser extension. A small TF-IDF + logistic regression "student" is trained to copy the
ensemble ("teacher"): its target for each message is the teacher's fraud probability (mixed half
and half with the true label where one exists). Extra real messages that have no label in our
training set are labelled by the teacher alone; that is what distillation adds.

The student is exported as plain JSON (vocabulary, IDF weights, coefficients, calibration) that
JavaScript can evaluate without any library. Reference predictions are computed FROM THE EXPORTED
JSON, so the JavaScript tests check the exact numbers the browser must produce.

    python training/train_student.py OUT   ->  OUT/fraud-student.json, OUT/student_meta.json,
                                               OUT/student_fixtures.json
"""

import json
import math
import random
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np
from scipy import sparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fraud_data  # noqa: E402
from train_fraud_model import false_alarm_rate, metrics  # noqa: E402

from app.modules.fraud_model import load_fraud_model  # noqa: E402

SEED = 42
VERSION = "fraud-student-1.0.0"
WORD = {"ngram_range": (1, 2), "min_df": 2, "max_features": 8000}
CHAR = {"analyzer": "char_wb", "ngram_range": (3, 5), "min_df": 3, "max_features": 16000}
C = 4.0


def _vectorizers() -> tuple[Any, Any]:
    from sklearn.feature_extraction.text import TfidfVectorizer

    word = TfidfVectorizer(sublinear_tf=True, dtype=np.float32, **WORD)  # type: ignore[arg-type]
    char = TfidfVectorizer(sublinear_tf=True, dtype=np.float32, **CHAR)  # type: ignore[arg-type]
    return word, char


def export(word: Any, char: Any, lr: Any, cal: dict[str, float]) -> dict[str, Any]:
    coef = lr.coef_[0]
    nw = len(word.vocabulary_)

    def part(vec: Any, offset: int) -> dict[str, Any]:
        terms = sorted(vec.vocabulary_, key=vec.vocabulary_.get)
        idx = [vec.vocabulary_[t] for t in terms]
        return {
            "terms": terms,
            "idf": [round(float(vec.idf_[i]), 4) for i in idx],
            "coef": [round(float(coef[offset + i]), 5) for i in idx],
        }

    return {
        "version": VERSION,
        "format": "Detecto TF-IDF student v1: lowercase; word tokens = runs of 2+ letters/digits/"
        "underscore, 1-2 grams joined by a space; char_wb 3-5 grams of each space-padded word; "
        "tf = 1 + ln(count); x = tf * idf; each part L2-normalised; margin = sum(x * coef) + "
        "intercept; p = 1 / (1 + exp(-(a * margin + b)))",
        "word": part(word, 0),
        "char": part(char, nw),
        "intercept": round(float(lr.intercept_[0]), 5),
        "calibration": {"a": round(cal["a"], 5), "b": round(cal["b"], 5)},
    }


def json_predict(model: dict[str, Any], analyzers: tuple[Any, Any], text: str) -> float:
    """Reference inference from the exported JSON alone (what the browser must reproduce)."""
    margin = model["intercept"]
    for name, analyze in zip(("word", "char"), analyzers, strict=True):
        part = model[name]
        index = {t: i for i, t in enumerate(part["terms"])}
        counts: dict[int, int] = {}
        for gram in analyze(text):
            if (i := index.get(gram)) is not None:
                counts[i] = counts.get(i, 0) + 1
        x = {i: (1 + math.log(c)) * part["idf"][i] for i, c in counts.items()}
        norm = math.sqrt(sum(v * v for v in x.values())) or 1.0
        margin += sum(v / norm * part["coef"][i] for i, v in x.items())
    z = model["calibration"]["a"] * margin + model["calibration"]["b"]
    return 1 / (1 + math.exp(-max(-60.0, min(60.0, z))))


def main(out: Path) -> None:
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_union

    teacher = load_fraud_model(ROOT / "models")
    if teacher is None:
        raise SystemExit("teacher model missing: run scripts/download_fraud_model.py")
    rows = fraud_data.load()
    sp = fraud_data.splits(rows)
    known = {r["text"] for r in rows}
    real_test = fraud_data.load_real_test([r["text"] for r in rows])
    held_out = {r["text"] for r in real_test}
    extra = [
        t
        for r in fraud_data.scamshield("train")
        if (t := fraud_data.clean(r["text"])) not in known and t not in held_out
    ]
    random.Random(SEED).shuffle(extra)  # noqa: S311 - reproducible sample
    extra = extra[:6000]

    train_x = [rows[i]["text"] for i in sp["train"]]
    train_y = np.array([rows[i]["label"] for i in sp["train"]], dtype=float)
    started = time.perf_counter()
    p_train = teacher.probabilities(train_x)
    p_extra = teacher.probabilities(extra) if extra else np.zeros(0)
    teacher_s = round(time.perf_counter() - started)
    texts = train_x + extra
    target = np.concatenate([0.5 * train_y + 0.5 * p_train, p_extra])

    word, char = _vectorizers()
    union = make_union(word, char)
    started = time.perf_counter()
    x = union.fit_transform(texts)
    # Soft targets: every message appears once as fraud (weight p) and once as not (weight 1-p)
    xx = sparse.vstack([x, x])
    yy = np.concatenate([np.ones(len(texts)), np.zeros(len(texts))])
    ww = np.concatenate([target, 1 - target])
    lr = LogisticRegression(C=C, max_iter=3000, random_state=SEED).fit(xx, yy, sample_weight=ww)
    fit_s = round(time.perf_counter() - started, 1)

    def margins(t: list[str]) -> np.ndarray:
        return np.asarray(lr.decision_function(union.transform(t)))

    val_x = [rows[i]["text"] for i in sp["validation"]]
    val_y = np.array([rows[i]["label"] for i in sp["validation"]])
    platt = LogisticRegression(C=1e6).fit(margins(val_x).reshape(-1, 1), val_y)
    cal = {"a": float(platt.coef_[0, 0]), "b": float(platt.intercept_[0])}
    model = export(word, char, lr, cal)
    analyzers = (word.build_analyzer(), char.build_analyzer())

    def student(t: list[str]) -> np.ndarray:
        return np.array([json_predict(model, analyzers, s) for s in t])

    test_x = [rows[i]["text"] for i in sp["test"]]
    test_y = np.array([rows[i]["label"] for i in sp["test"]])
    india = fraud_data.load_eval()
    india_x, india_y = [r["text"] for r in india], np.array([r["label"] for r in india])
    real_x, real_y = [r["text"] for r in real_test], np.array([r["label"] for r in real_test])
    s_test, t_test = student(test_x), teacher.probabilities(test_x)
    s_real, t_real = student(real_x), teacher.probabilities(real_x)
    s_india = student(india_x)
    kinds = np.array([r["kind"] for r in real_test])

    def strip(m: dict[str, Any]) -> dict[str, Any]:
        m.pop("calibration_curve", None)
        return m

    out.mkdir(parents=True, exist_ok=True)
    blob = json.dumps(model, ensure_ascii=False, separators=(",", ":"))
    (out / "fraud-student.json").write_text(blob, encoding="utf-8")
    started = time.perf_counter()
    for t in test_x[:200]:
        json_predict(model, analyzers, t)
    meta = {
        "version": VERSION,
        "teacher": teacher.version,
        "model": "TF-IDF (word 1-2 + character 3-5 grams) + logistic regression, distilled",
        "settings": {
            "word": {**WORD, "ngram_range": list(WORD["ngram_range"])},
            "char": {**CHAR, "ngram_range": list(CHAR["ngram_range"])},
            "C": C,
            "sublinear_tf": True,
            "target": "0.5 x true label + 0.5 x teacher probability; teacher alone for "
            "the extra unlabelled messages",
        },  # fmt: skip
        "data": {
            "labelled_train": len(train_x),
            "extra_teacher_labelled": len(extra),
            "validation": len(val_x),
            "test": len(test_x),
        },  # fmt: skip
        "features": len(model["word"]["terms"]) + len(model["char"]["terms"]),
        "size_kb": round(len(blob.encode()) / 1024),
        "teacher_seconds": teacher_s,
        "fit_seconds": fit_s,
        "calibration": cal,
        "test": strip(metrics(test_y, s_test)),
        "india": strip(metrics(india_y, s_india)),
        "real_test": strip(metrics(real_y, s_real)),
        "real_test_by_kind": {k: false_alarm_rate(s_real[kinds == k]) for k in sorted(set(kinds))},
        "agreement_with_teacher": {
            "test": round(float(((s_test >= 0.5) == (t_test >= 0.5)).mean()), 4),
            "real_test": round(float(((s_real >= 0.5) == (t_real >= 0.5)).mean()), 4),
            "test_probability_correlation": round(float(np.corrcoef(s_test, t_test)[0, 1]), 4),
        },
        "teacher_test": strip(metrics(test_y, t_test)),
        "teacher_real_test": strip(metrics(real_y, t_real)),
        "ms_per_message_python_reference": round((time.perf_counter() - started) / 200 * 1000, 2),
    }
    (out / "student_meta.json").write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
    rng = random.Random(SEED)  # noqa: S311
    sample = (
        rng.sample(test_x, 30)
        + rng.sample(india_x, 10)
        + [
            "Share your OTP now or your account will be blocked",
            "Are we still meeting for lunch tomorrow?",
            "आपका खाता बंद हो जाएगा, तुरंत KYC अपडेट करें 🙏",
            "Congrats!! You won ₹50,000 😀 claim at http://win.example",
        ]
    )
    fixtures = [{"text": t, "p": json_predict(model, analyzers, t)} for t in sample]
    (out / "student_fixtures.json").write_text(
        json.dumps(fixtures, ensure_ascii=False, indent=1) + "\n", encoding="utf-8"
    )
    print(json.dumps({k: meta[k] for k in ("size_kb", "features", "agreement_with_teacher")}))
    print("test", meta["test"]["f1"], "teacher", meta["teacher_test"]["f1"])
    print("real", meta["real_test"]["f1"], "teacher", meta["teacher_real_test"]["f1"])


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "models" / "student")
