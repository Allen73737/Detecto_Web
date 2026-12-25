"""Robustness benchmark: do disguised scams still get caught?

Scammers disguise words to slip past filters ("0TP", "K.Y.C", look-alike letters, hidden
characters, emoji inside words, full-width letters). This script disguises real scams in seven
ways and measures how many the shipped fraud model and the rule layer still catch, WITHOUT and
WITH Detecto's normalisation defence (app/modules/normalise.py). It also checks the defence does
not raise false alarms on honest messages.

Fairness: attacks pick random words (each word of 4+ letters with probability 0.5), not only the
words in the defence's keyword list, so the defence is not tested on its own answers.

    python training/eval_robustness.py      ->  training/reports/robustness.json
"""

import json
import random
import sys
from collections.abc import Callable
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fraud_data  # noqa: E402

from app.modules.fraud_model import load_fraud_model  # noqa: E402
from app.modules.normalise import normalise  # noqa: E402
from app.modules.rules import run_rules  # noqa: E402

SEED = 42
SAMPLE = 400  # real scams sampled (plus every Indian scam); keeps a laptop run under ~15 minutes
LEET = str.maketrans("oeais", "03415")
CYRILLIC = str.maketrans("aeopcxyAEOPCXH", "аеорсхуАЕОРСХН")
EMOJI = ["🎁", "🔥", "💰", "✅", "⚡", "😀"]


def _fullwidth(w: str) -> str:
    return "".join(chr(ord(c) + 0xFEE0) if "!" <= c <= "~" else c for c in w)


def _inside(w: str, filler: Callable[[], str]) -> str:
    if len(w) < 2:
        return w
    k = len(w) // 2
    return w[:k] + filler() + w[k:]


def attacks(rng: random.Random) -> dict[str, Callable[[str], str]]:
    return {
        "digits for letters (leetspeak)": lambda w: w.translate(LEET),
        "look-alike Cyrillic letters": lambda w: w.translate(CYRILLIC),
        "spaced or dotted letters": lambda w: ".".join(w.upper()) if len(w) <= 6 else " ".join(w),
        "invisible characters inside words": lambda w: "\u200b".join(w),
        "emoji inside words": lambda w: _inside(w, lambda: rng.choice(EMOJI)),
        "full-width letters": _fullwidth,
    }


def disguise(text: str, attack: Callable[[str], str], rng: random.Random) -> str:
    def one(word: str) -> str:
        letters = sum(c.isalpha() for c in word)
        return attack(word) if letters >= 4 and rng.random() < 0.5 else word

    return " ".join(one(w) for w in text.split(" "))


def main() -> None:
    model = load_fraud_model(ROOT / "models")
    if model is None:
        raise SystemExit("no fraud model installed (scripts/download_fraud_model.py)")
    rows = fraud_data.load()
    real = fraud_data.load_real_test([r["text"] for r in rows])
    india = fraud_data.load_eval()
    rng = random.Random(SEED)  # noqa: S311 - reproducible test sampling, not security
    real_scams = [r["text"] for r in real if r["label"] == 1]
    scams = rng.sample(real_scams, min(SAMPLE, len(real_scams)))
    scams += [r["text"] for r in india if r["label"] == 1]
    honest = [r["text"] for r in real if r["label"] == 0] + [
        r["text"] for r in india if r["label"] == 0
    ]

    def raw(texts: list[str]) -> np.ndarray:  # the model WITHOUT the defence
        z = np.clip(model.a * model.margins(texts) + model.b, -60, 60)
        return np.asarray(1 / (1 + np.exp(-z)))

    def rules_rate(texts: list[str], defended: bool) -> float:
        return float(np.mean([bool(run_rules(normalise(t) if defended else t)) for t in texts]))

    def rate(p: np.ndarray) -> float:
        return round(float((p >= 0.5).mean()), 4)

    result: dict[str, object] = {
        "model": model.version,
        "scams": len(scams),
        "honest": len(honest),
        "attack_rule": "each word of 4+ letters disguised with probability 0.5 (seed 42)",
    }
    per: dict[str, dict[str, float]] = {
        "no disguise": {
            "model_without_defence": rate(raw(scams)),
            "model_with_defence": rate(model.probabilities(scams)),
            "rules_without_defence": round(rules_rate(scams, False), 4),
            "rules_with_defence": round(rules_rate(scams, True), 4),
        }
    }
    fns = attacks(rng)
    fns["mixed (a random disguise per word)"] = lambda w: rng.choice(list(attacks(rng).values()))(w)
    for name, fn in fns.items():
        disguised = [disguise(t, fn, rng) for t in scams]
        per[name] = {
            "model_without_defence": rate(raw(disguised)),
            "model_with_defence": rate(model.probabilities(disguised)),
            "rules_without_defence": round(rules_rate(disguised, False), 4),
            "rules_with_defence": round(rules_rate(disguised, True), 4),
        }
        print(name, per[name], flush=True)
    result["caught"] = per
    result["honest_flagged"] = {
        "without_defence": rate(raw(honest)),
        "with_defence": rate(model.probabilities(honest)),
    }
    print("honest", result["honest_flagged"])
    out = ROOT / "training" / "reports" / "robustness.json"
    out.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
