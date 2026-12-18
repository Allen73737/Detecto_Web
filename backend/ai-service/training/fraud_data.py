"""Data for the FRAUD model (label = fraud vs not fraud, unlike the older spam model).

Sources
  1. Mishra & Soni, "SMS Phishing Dataset for Machine Learning and Pattern Recognition",
     Mendeley Data, doi:10.17632/f45bkkt8pr.1, CC BY 4.0. Real SMS labelled ham / spam /
     smishing. smishing -> fraud; ham and spam (advertising) -> not fraud.
  2. Ridham115/indian-scam-sms-synthetic-audited (Hugging Face), CC BY 4.0. LLM-written, audited
     Indian scam messages and their genuine look-alikes (English, Hindi, Hinglish, code-mixed).
  3. 165 real Indian adverts from four brands (carnageiron/scam-ham-india, Apache-2.0): not fraud.
  4. 160 scams and 100 honest look-alikes written for Detecto, for scam types no dataset covers.
  5. Up to 2,500 real reported scams and all real honest/advert SMS from Scam Shield (CC BY 4.0).
Evaluation only
  6. Scam Shield's held-out real test split (near-copies of training messages removed).
  7. training/eval/india_messages.csv (see its README).

Splits are GROUPED: near-duplicate messages always land in the same split. Template families are
common in SMS data, and a plain random split would leak them into the test set.
"""

import csv
import hashlib
import random
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.security.redaction import redact  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DATASETS = ROOT / "training" / "datasets"  # vendored, CC BY 4.0 (see its README)
EVAL = ROOT / "training" / "eval" / "india_messages.csv"
SEED = 42

SMISHING = DATASETS / "smishing_5971.csv"
INDIA = DATASETS / "india_synthetic_audited.csv"
ADVERTS = DATASETS / "india_adverts.csv"
# Real reported SMS (rasheq/scam-shield-sms, CC BY 4.0): only its real SMS rows, vendored.
SCAMSHIELD = DATASETS / "scamshield_real_sms.csv"
SCAMSHIELD_MAX_SCAMS = 2500  # it holds 9,000+ scams; more would drown every other source
# Brands whose adverts are in the training data. Every other brand in the evaluation set is
# unseen, so false alarms on those show whether the model generalises.
SEEN_BRANDS = re.compile(
    r"airtel|\bvi\b|/vi|shoppers ?stop|shsp\.in|bit\.ly/ss|lenskart|lskt|wynk", re.IGNORECASE
)
SOURCES: list[dict[str, Any]] = [
    {
        "name": "SMS Phishing Dataset for Machine Learning and Pattern Recognition",
        "authors": "Sandhya Mishra, Devpriya Soni (2022)",
        "licence": "CC BY 4.0",
        "url": "https://data.mendeley.com/datasets/f45bkkt8pr/1",
        "kind": "real SMS",
    },
    {
        "name": "Indian Scam SMS (synthetic, audited)",
        "authors": "Ridham115 (Hugging Face)",
        "licence": "CC BY 4.0",
        "url": "https://huggingface.co/datasets/Ridham115/indian-scam-sms-synthetic-audited",
        "kind": "synthetic, audited",
    },
    {
        "name": "Indian adverts from Scam/Spam India Dataset (four brands only)",
        "authors": "carnageiron (Hugging Face)",
        "licence": "Apache-2.0",
        "url": "https://huggingface.co/datasets/carnageiron/scam-ham-india",
        "kind": "real SMS adverts, all labelled not fraud",
    },
    {
        "name": "Scam Shield SMS, real reports only (IMC 2025 smishing study and NCSU)",
        "authors": "rasheq (Hugging Face), from Agarwal et al. (IMC 2025) and NCSU releases",
        "licence": "CC BY 4.0 (NCSU part MIT)",
        "url": "https://huggingface.co/datasets/rasheq/scam-shield-sms",
        "kind": "real SMS reported by people; its held-out test split is used only for testing",
    },
    {
        "name": "Detecto scam types and honest look-alikes",
        "authors": "written for this project with an AI assistant (2026)",
        "licence": "MIT",
        "url": "https://github.com/Allen73737/Detecto_Web/tree/main/backend/ai-service/training/datasets",
        "kind": "invented messages, not real traffic",
    },
]


def scamshield(split: str) -> list[dict[str, str]]:
    """Real SMS rows of one split ("train" or "test"), placeholders turned into ordinary text.

    The CSV holds only the dataset's real SMS from the IMC 2025 smishing study and NCSU
    (its emails, written, translated and Mendeley-copied rows were left out when vendoring).
    """
    with SCAMSHIELD.open(encoding="utf-8", newline="") as f:
        rows = [r for r in csv.DictReader(f) if r["split"] == split]
    return [
        {
            "text": r["text"]
            .replace("<PHONE_NUMBER>", "98765432 10")
            .replace("<EMAIL_ADDRESS>", "contact@mail.com")
            .replace("<NUMBER>", "4821")
            .replace("<URL>", "http://link.example"),
            "label": r["label"],
            "family": r["family"],
        }
        for r in rows
    ]


def clean(text: str) -> str:
    """Normalise spaces and apply Detecto's own masking, so training sees what the service sees."""
    return redact(re.sub(r"\s+", " ", text).strip()).text


def _rows(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", errors="replace", newline="") as f:
        return list(csv.DictReader(f))


def load() -> list[dict[str, Any]]:
    """Every training message as {text, label, source, origin}; exact duplicates removed."""
    rows: list[dict[str, Any]] = []
    for r in _rows(SMISHING):
        origin = r["LABEL"].strip().lower()
        rows.append(
            {
                "text": clean(r["TEXT"]),
                "label": int(origin == "smishing"),
                "source": "smishing_5971",
                "origin": origin,
            }
        )
    for r in _rows(INDIA):
        rows.append(
            {
                "text": clean(r["text"]),
                "label": int(r["label"] == "scam"),
                "source": "india_synthetic",
                "origin": f"{r['label']}:{r['language']}",
            }
        )
    for r in _rows(ADVERTS):
        rows.append(
            {"text": clean(r["text"]), "label": 0, "source": "india_adverts", "origin": "spam"}
        )
    shield = scamshield("train")
    random.Random(SEED).shuffle(shield)  # noqa: S311 - reproducible sample
    scams = 0
    for r in shield:
        if r["label"] == "scam":
            scams += 1
            if scams > SCAMSHIELD_MAX_SCAMS:
                continue
        rows.append(
            {
                "text": clean(r["text"]),
                "label": int(r["label"] == "scam"),
                "source": "scamshield_real",
                "origin": r["label"],
            }
        )
    for name, label in (("scam_types_authored.txt", 1), ("honest_lookalikes_authored.txt", 0)):
        for line in (DATASETS / name).read_text(encoding="utf-8").splitlines():
            if line.strip() and not line.startswith("#"):
                rows.append(
                    {
                        "text": clean(line),
                        "label": label,
                        "source": "detecto_authored",
                        "origin": "scam" if label else "safe",
                    }
                )
    seen: dict[str, int] = {}
    conflicts: set[str] = set()
    for r in rows:
        key = r["text"].lower()
        if key in seen and seen[key] != r["label"]:
            conflicts.add(key)
        seen[key] = r["label"]
    out, used = [], set()
    for r in rows:
        key = r["text"].lower()
        if not key or key in used or key in conflicts:  # contradictory labels are dropped
            continue
        used.add(key)
        out.append(r)
    return out


def load_eval() -> list[dict[str, Any]]:
    out = []
    for r in _rows(EVAL):
        kind = r["kind"]
        if kind == "advert_or_notice":
            kind += "_seen_brand" if SEEN_BRANDS.search(r["text"]) else "_unseen_brand"
        out.append({"text": clean(r["text"]), "label": int(r["label"]), "kind": kind})
    return out


def load_real_test(train_texts: list[str]) -> list[dict[str, Any]]:
    """Scam Shield's held-out REAL test messages, minus near-copies of any training message."""
    from sklearn.feature_extraction.text import TfidfVectorizer

    test = [
        {"text": clean(r["text"]), "label": int(r["label"] == "scam"), "kind": r["label"],
         "family": r["family"]}
        for r in scamshield("test")
    ]  # fmt: skip
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(4, 4), dtype=np.float32).fit(
        [_normalised(t) for t in train_texts]
    )
    a = vec.transform([_normalised(r["text"]) for r in test])
    b = vec.transform([_normalised(t) for t in train_texts])
    near = np.zeros(len(test), dtype=bool)
    for start in range(0, a.shape[0], 400):
        near[start : start + 400] = (a[start : start + 400] @ b.T).max(
            axis=1
        ).toarray().ravel() >= 0.75
    return [r for r, n in zip(test, near, strict=True) if not n]


def _normalised(text: str) -> str:
    return re.sub(r"\d+", "0", text.lower())


def groups_of(texts: list[str], threshold: float = 0.75) -> np.ndarray:
    """Near-duplicate clusters: connected components of character 4-gram cosine >= threshold."""
    from scipy.sparse import vstack
    from scipy.sparse.csgraph import connected_components
    from sklearn.feature_extraction.text import TfidfVectorizer

    x = TfidfVectorizer(
        analyzer="char_wb", ngram_range=(4, 4), dtype=np.float32, max_df=0.05
    ).fit_transform([_normalised(t) for t in texts])
    blocks = []
    for start in range(0, x.shape[0], 500):  # in blocks, to stay small in memory
        sim = (x[start : start + 500] @ x.T).tocsr()
        sim.data[sim.data < threshold] = 0
        sim.eliminate_zeros()
        blocks.append(sim)
    return np.asarray(connected_components(vstack(blocks), directed=False)[1])


def splits(rows: list[dict[str, Any]]) -> dict[str, list[int]]:
    """Grouped 70 / 15 / 15 split (fixed seed), balanced within each source and label."""
    groups = groups_of([r["text"] for r in rows])
    members: dict[int, list[int]] = {}
    for i, g in enumerate(groups):
        members.setdefault(int(g), []).append(i)
    by_stratum: dict[str, list[list[int]]] = {}
    for idx in members.values():
        top = Counter(f"{rows[i]['source']}:{rows[i]['label']}" for i in idx).most_common(1)
        by_stratum.setdefault(top[0][0], []).append(idx)
    out: dict[str, list[int]] = {"train": [], "validation": [], "test": []}
    rng = np.random.default_rng(SEED)
    # Project-written data goes last, so the other sources keep the split they had before it existed.
    for key in sorted(by_stratum, key=lambda k: (k.startswith("detecto"), k)):
        clusters = by_stratum[key]
        order = [clusters[i] for i in rng.permutation(len(clusters))]
        target = 0.15 * sum(len(c) for c in clusters)
        count = {"test": 0, "validation": 0}
        for c in order:
            # Very large clusters go to train so one template family cannot dominate a test score.
            name = next(
                (k for k in ("test", "validation") if count[k] < target and len(c) <= target / 3),
                "train",
            )
            out[name].extend(c)
            if name != "train":
                count[name] += len(c)
    return {k: sorted(v) for k, v in out.items()}


def describe(rows: list[dict[str, Any]], sp: dict[str, list[int]]) -> dict[str, Any]:
    digest = hashlib.sha256("\n".join(r["text"] for r in rows).encode()).hexdigest()
    return {
        "sources": SOURCES,
        "n": len(rows),
        "fraud": sum(r["label"] for r in rows),
        "not_fraud": sum(1 - r["label"] for r in rows),
        "by_source_and_label": dict(
            sorted(Counter(f"{r['source']}:{r['origin'].split(':')[0]}" for r in rows).items())
        ),
        "splits": {
            k: {"n": len(v), "fraud": sum(rows[i]["label"] for i in v)} for k, v in sp.items()
        },
        "split_method": "grouped by near-duplicate cluster, stratified by source and label, seed 42",
        "sha256": digest,
    }


if __name__ == "__main__":
    import json

    data = load()
    sys.stdout.write(json.dumps(describe(data, splits(data)), indent=2) + "\n")
