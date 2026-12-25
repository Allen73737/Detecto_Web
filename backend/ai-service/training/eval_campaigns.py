"""Choose and test the campaign wording threshold on real reported scams (Scam Shield).

A campaign should hold one kind of scam, so purity is measured against the dataset's scam
family labels: purity = share of campaign members whose family is the campaign's most common
family. Families are broad (one family holds many campaigns), so a family is NOT expected to be
one campaign; only mixing families inside a campaign counts as an error.

Rule (fixed before looking): the LOWEST threshold whose campaigns are >= 95% pure on the
training split (lower threshold = more reports grouped). Then the test split is measured once.

    python training/eval_campaigns.py   ->  training/reports/campaigns_eval.json
"""

import json
import random
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fraud_data  # noqa: E402

from app.intelligence.campaigns import find_campaigns  # noqa: E402

THRESHOLDS = (0.4, 0.5, 0.6, 0.7, 0.8)
SAMPLE = 2000


def _unplaceholder(text: str) -> str:
    """Put the dataset's own masks back: fraud_data fills them with ONE fixed fake link, number
    and address, which would wrongly make hundreds of unrelated scams 'share' an entity."""
    return (
        text.replace("http://link.example", "<URL>")
        .replace("98765432 10", "<PHONE_NUMBER>")
        .replace("contact@mail.com", "<EMAIL_ADDRESS>")
    )


def measure(rows: list[dict[str, str]], threshold: float) -> dict[str, float]:
    entries = [{"id": str(i), "text": _unplaceholder(r["text"])} for i, r in enumerate(rows)]
    found = find_campaigns(entries, threshold)["campaigns"]
    family = {str(i): r["family"] for i, r in enumerate(rows)}
    grouped = sum(c["size"] for c in found)
    pure = sum(Counter(family[m] for m in c["entries"]).most_common(1)[0][1] for c in found)
    return {
        "threshold": threshold,
        "campaigns": len(found),
        "reports_grouped": round(grouped / len(rows), 4),
        "purity": round(pure / grouped, 4) if grouped else 1.0,
        "largest": max((c["size"] for c in found), default=0),
    }


def main() -> None:
    rng = random.Random(42)  # noqa: S311 - reproducible sampling
    train = [r for r in fraud_data.scamshield("train") if r["label"] == "scam"]
    test = [r for r in fraud_data.scamshield("test") if r["label"] == "scam"]
    train = rng.sample(train, min(SAMPLE, len(train)))
    sweep = [measure(train, t) for t in THRESHOLDS]
    for s in sweep:
        print("train", s, flush=True)
    ok = [s for s in sweep if s["purity"] >= 0.95]
    chosen = min(ok, key=lambda s: s["threshold"])["threshold"] if ok else max(THRESHOLDS)
    result = {
        "rule": "lowest threshold with campaign purity >= 0.95 on the training split",
        "chosen_threshold": chosen,
        "train_sweep": sweep,
        "test": measure(test, chosen),
        "data": "Scam Shield real reported scam SMS (CC BY 4.0); purity against its family labels",
    }
    print("test", result["test"])
    (ROOT / "training" / "reports" / "campaigns_eval.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
