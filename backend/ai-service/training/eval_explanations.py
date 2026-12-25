"""Are the highlighted phrases really why the model said "fraud"? (explanation faithfulness)

Detecto explains the fraud model by occlusion: each phrase is removed in turn and the phrases
whose removal lowers the fraud log-odds most are highlighted. A faithful explanation passes a
deletion test: removing the top-k highlighted phrases should lower the fraud probability far more
than removing k random phrases of the same size from the same message.

Measured on real reported scams and Indian scams that the shipped model flags (p >= 0.5):
average probability drop and share of messages that fall below 0.5 ("flipped"), for k = 1, 2, 3.

    python training/eval_explanations.py   ->  training/reports/explanations_eval.json
"""

import json
import random
import re
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fraud_data  # noqa: E402

from app.modules import fraud_model as fm  # noqa: E402

SEED = 42
SAMPLE = 150
KS = (1, 2, 3)


def spans(text: str) -> list[tuple[int, int]]:
    """The same phrase chunks the occlusion explainer uses (fraud_model.influential_phrases)."""
    words = [(m.start(), m.end()) for m in re.finditer(r"\S+", text)]
    step = max(2, -(-len(words) // fm.MAX_OCCLUSIONS))
    return [
        (words[i][0], words[min(i + step, len(words)) - 1][1]) for i in range(0, len(words), step)
    ]


def remove(text: str, cut: list[tuple[int, int]]) -> str:
    for s, e in sorted(cut, reverse=True):
        text = text[:s] + " " + text[e:]
    return re.sub(r"\s+", " ", text).strip()


def main() -> None:
    model = fm.load_fraud_model(ROOT / "models")
    if model is None:
        raise SystemExit("no fraud model installed")
    rows = fraud_data.load()
    real = fraud_data.load_real_test([r["text"] for r in rows])
    india = fraud_data.load_eval()
    rng = random.Random(SEED)  # noqa: S311 - reproducible sampling
    pool = [r["text"] for r in real if r["label"] == 1]
    texts = rng.sample(pool, min(SAMPLE, len(pool))) + [r["text"] for r in india if r["label"]]
    texts = [t for t in texts if fm.MIN_WORDS <= fm.word_count(t) <= fm.MAX_WORDS]
    base = model.probabilities(texts)
    flagged = [(t, float(p)) for t, p in zip(texts, base, strict=True) if p >= 0.5]

    result: dict[str, object] = {"model": model.version, "messages": len(flagged)}
    per_k: dict[str, dict[str, float]] = {}
    for k in KS:
        top_texts, rand_texts, base_p = [], [], []
        for t, p in flagged:
            chunks = spans(t)
            if len(chunks) <= k:
                continue
            top = [(s, e) for _ph, _d, s, e in model.influential_phrases(t, top=k)]
            if len(top) < k:  # fewer phrases mattered than k: pad with the next chunks in order
                top += [c for c in chunks if c not in top][: k - len(top)]
            top_texts.append(remove(t, top))
            rand_texts.append(remove(t, rng.sample(chunks, k)))
            base_p.append(p)
        bp = np.array(base_p)
        pt, pr = model.probabilities(top_texts), model.probabilities(rand_texts)
        per_k[f"k={k}"] = {
            "messages": len(bp),
            "drop_explained": round(float((bp - pt).mean()), 4),
            "drop_random": round(float((bp - pr).mean()), 4),
            "flipped_explained": round(float((pt < 0.5).mean()), 4),
            "flipped_random": round(float((pr < 0.5).mean()), 4),
        }
        print(k, per_k[f"k={k}"], flush=True)
    result["deletion_test"] = per_k
    result["method"] = (
        "Occlusion explanation (phrases ranked by drop in fraud log-odds when removed) vs the "
        "same number of random phrases of the same chunk size, removed from the same message."
    )
    (ROOT / "training" / "reports" / "explanations_eval.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
