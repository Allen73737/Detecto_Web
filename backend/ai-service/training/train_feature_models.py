"""Train Detecto's specialised models: phishing links, phishing emails, fake jobs, scam type.

    python training/train_feature_models.py OUT_DIR

Rules fixed before any result was seen
  - Candidates are compared by validation PR-AUC; the best one ships.
  - Probabilities are calibrated (Platt) on validation. The test split is used once.
  - Groups that could leak never cross splits: a website (links), a near-duplicate (text).
  - Each model also faces data from a source it never saw, because scores inside one dataset
    are flattering.
"""

import csv
import hashlib
import io
import json
import random
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline, make_union

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fraud_data  # noqa: E402
import model_info  # noqa: E402
from train_fraud_model import metrics, sigmoid  # noqa: E402

from app.modules import feature_models as fm  # noqa: E402
from app.recognition.entities import registered_domain  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
EVAL = ROOT / "training" / "eval"
DATASETS = ROOT / "training" / "datasets"
HF = "https://huggingface.co/datasets"
ZENODO = "https://zenodo.org/api/records/8339691/files"
SEED = 42
csv.field_size_limit(10**9)
Split = dict[str, list[int]]


def fetch(url: str) -> bytes:
    print("downloading", url, flush=True)
    with urllib.request.urlopen(url, timeout=900) as r:  # noqa: S310 - fixed https URLs
        data: bytes = r.read()
    return data


def group_split(groups: list[Any], labels: list[int]) -> Split:
    """70/15/15 by group, balanced by each group's majority label."""
    members: dict[Any, list[int]] = defaultdict(list)
    for i, g in enumerate(groups):
        members[g].append(i)
    strata: dict[int, list[list[int]]] = defaultdict(list)
    for idx in members.values():
        strata[int(np.mean([labels[i] for i in idx]) >= 0.5)].append(idx)
    rng = random.Random(SEED)  # noqa: S311 - reproducible split, not security
    out: Split = {"train": [], "validation": [], "test": []}
    for key in sorted(strata):
        clusters = strata[key]
        rng.shuffle(clusters)
        target = 0.15 * sum(map(len, clusters))
        count = {"test": 0, "validation": 0}
        for c in clusters:
            name = next(
                (k for k in count if count[k] < target and len(c) <= max(1, target / 3)), "train"
            )
            out[name] += c
            if name != "train":
                count[name] += len(c)
    return out


def platt(margin: np.ndarray, y: np.ndarray) -> dict[str, float]:
    m = LogisticRegression(C=1e6).fit(margin.reshape(-1, 1), y)
    return {"a": float(m.coef_[0, 0]), "b": float(m.intercept_[0])}


def prob(cal: dict[str, float], margin: np.ndarray) -> np.ndarray:
    return sigmoid(cal["a"] * margin + cal["b"])


def flagged(p: np.ndarray) -> dict[str, Any]:
    return {
        "n": len(p),
        "flagged": int((p >= 0.5).sum()),
        "rate": round(float((p >= 0.5).mean()), 4),
    }


def slim(m: dict[str, Any]) -> dict[str, Any]:
    return {k: m[k] for k in ("precision", "recall", "f1", "pr_auc")}


def splits_info(sp: Split, y: np.ndarray) -> dict[str, Any]:
    return {k: {"n": len(v), "positive": int(y[v].sum())} for k, v in sp.items()}


def word_model(vocabulary: list[str] | None = None, c: float = 5.0) -> Any:
    return make_pipeline(
        TfidfVectorizer(
            ngram_range=(1, 2), min_df=1 if vocabulary else 3, max_df=1.0 if vocabulary else 0.6,
            max_features=None if vocabulary else 40_000, sublinear_tf=True, vocabulary=vocabulary,
            dtype=np.float32,
        ),
        LogisticRegression(C=c, max_iter=3000, random_state=SEED),
    )  # fmt: skip


# ------------------------------------------------------------------------------------- links


def site_of(url: str) -> str:
    return registered_domain(fm.url_text(url).split("/")[0].split(":")[0])


def current_phishing(exclude: set[str], count: int) -> list[str]:
    """Current phishing links from Phishing.Database, at most one per website."""
    raw = fetch(
        "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/"
        "phishing-links-ACTIVE.txt"
    ).decode("utf-8", "replace")
    pool = [
        ln.strip()
        for ln in raw.splitlines()
        if ln.startswith("http") and "@" not in ln and len(ln) < 400
    ]
    random.Random(SEED).shuffle(pool)  # noqa: S311
    out, used = [], set(exclude)
    for u in pool:
        d = site_of(u)
        if d not in used:
            used.add(d)
            out.append(u)
        if len(out) == count:
            break
    return out


def warn_threshold(y: np.ndarray, p: np.ndarray, precision: float = 0.97) -> float:
    """Lowest probability at which warnings on the validation split are right 97% of the time."""
    for t in np.arange(0.5, 0.99, 0.01):
        hit = p >= t
        if hit.any() and y[hit].mean() >= precision:
            return round(float(t), 2)
    return 0.99


def train_url() -> tuple[Any, dict[str, Any]]:
    import pandas as pd

    frames = [
        pd.read_parquet(
            io.BytesIO(fetch(f"{HF}/pirocheto/phishing-url/resolve/main/data/{s}.parquet")),
            columns=["url", "status"],
        )
        for s in ("train", "test")
    ]
    rows = {
        u: int(s == "phishing") for f in frames for u, s in zip(f["url"], f["status"], strict=True)
    }
    # Version 1 flagged 39% of genuine bank and government pages: the public data has almost no
    # honest login pages. Version 2 adds real ones (training/build_honest_urls.py) and the same
    # number of current phishing links, one per website. Test websites stay separate.
    with (DATASETS / "honest_urls.csv").open(encoding="utf-8") as fh:
        honest = [r["url"] for r in csv.DictReader(fh)]
    rows |= dict.fromkeys(honest, 0)
    taken = {site_of(u) for u in rows}
    current = current_phishing(taken, len(honest) + 3000)
    recent, extra = current[:3000], current[3000:]
    rows |= dict.fromkeys(extra, 1)
    urls = sorted(rows)
    y = np.array([rows[u] for u in urls])
    domains = [registered_domain(fm.url_text(u).split("/")[0].split(":")[0]) for u in urls]
    sp = group_split(domains, y.tolist())
    xtr = [urls[i] for i in sp["train"]]
    chars = make_pipeline(
        TfidfVectorizer(
            analyzer="char", ngram_range=(2, 5), min_df=4, max_features=60_000,
            sublinear_tf=True, dtype=np.float32,
        ),
        LogisticRegression(C=10, max_iter=3000, random_state=SEED),
    ).fit([fm.url_text(u) for u in xtr], y[sp["train"]])  # fmt: skip
    shape = HistGradientBoostingClassifier(
        max_iter=300, learning_rate=0.06, l2_regularization=1.0, random_state=SEED
    ).fit(np.array([fm.url_vector(u) for u in xtr]), y[sp["train"]])
    candidates = {
        "character n-grams + logistic regression": {"chars": chars},
        "link shape + gradient boosting": {"shape": shape},
        "ensemble of both": {"chars": chars, "shape": shape},
    }
    results: dict[str, Any] = {}
    cals: dict[str, dict[str, float]] = {}
    for name, parts in candidates.items():
        mv = fm.url_margins(parts, [urls[i] for i in sp["validation"]])
        cals[name] = platt(mv, y[sp["validation"]])
        mt = fm.url_margins(parts, [urls[i] for i in sp["test"]])
        results[name] = {
            "validation": metrics(y[sp["validation"]], prob(cals[name], mv)),
            "test": metrics(y[sp["test"]], prob(cals[name], mt)),
        }
    best = max(results, key=lambda k: results[k]["validation"]["pr_auc"])
    parts, cal = candidates[best], cals[best]

    def p_of(u: list[str]) -> np.ndarray:
        return prob(cal, fm.url_margins(parts, u))

    official = [
        ln.strip()
        for ln in (EVAL / "official_urls.txt").read_text(encoding="utf-8").splitlines()
        if ln.startswith("http")
    ]
    p_val = p_of([urls[i] for i in sp["validation"]])
    warn = warn_threshold(y[sp["validation"]], p_val)

    def warned(p: np.ndarray) -> dict[str, Any]:
        return {
            "n": len(p),
            "flagged": int((p >= warn).sum()),
            "rate": round(float((p >= warn).mean()), 4),
        }

    off_p = p_of(official)
    return parts, {
        "version": "url-2.0.0",
        "warn_at": warn,
        "model": best,
        "label": "phishing link vs. honest link",
        "data": "Web page phishing detection (Hannousse & Yahiouche, CC BY 4.0) + honest pages from "
        "Common Crawl + current links from Phishing.Database (MIT)",
        "n": len(urls),
        "splits": splits_info(sp, y),
        "calibration": cal,
        "candidates": {k: {s: slim(m) for s, m in v.items()} for k, v in results.items()},
        "validation": results[best]["validation"],
        "test": results[best]["test"],
        "unseen": {
            "current phishing links from Phishing.Database caught": warned(p_of(recent)),
            "official Indian and well-known addresses wrongly flagged": warned(off_p),
            "honest public-dataset test links wrongly flagged": warned(
                p_of([urls[i] for i in sp["test"] if y[i] == 0])
            ),
        },
        "official_flagged": [u for u, p in zip(official, off_p, strict=True) if p >= warn],
    }


# ------------------------------------------------------------------------------------ emails


def emails(name: str) -> list[tuple[str, int]]:
    text = fetch(f"{ZENODO}/{name}.csv/content").decode("utf-8", "replace").replace("\0", "")
    out, seen = [], set()
    for r in csv.DictReader(io.StringIO(text)):
        label = (r.get("label") or "").strip()
        t = fm.email_text(r.get("subject") or "", r.get("body") or "")
        if label in ("0", "1") and len(t) > 60 and t[:400] not in seen:
            seen.add(t[:400])
            out.append((t, int(label)))
    print(name, len(out), Counter(v for _, v in out), flush=True)
    return out


def train_email() -> tuple[Any, dict[str, Any]]:
    rng = random.Random(SEED)  # noqa: S311
    texts: list[str] = []
    y_list: list[int] = []
    sources: list[str] = []

    def add(source: str, items: list[str], label: int, cap: int) -> None:
        rng.shuffle(items)
        for t in items[:cap]:
            texts.append(t)
            y_list.append(label)
            sources.append(source)

    adverts: list[str] = []
    for src in ("Nazario", "Nigerian_Fraud"):  # real phishing and advance-fee mail
        add(src, [t for t, v in emails(src) if v == 1], 1, 4000)
    for src in ("Enron", "SpamAssasin", "Ling", "CEAS_08"):
        data = emails(src)
        add(src, [t for t, v in data if v == 0], 0, 4000)
        if src in ("SpamAssasin", "Ling"):
            adverts += [t for t, v in data if v == 1]
    y = np.array(y_list)
    sp = group_split([re.sub(r"\W+", "", t)[:80] for t in texts], y_list)

    # Words that occur in one archive only identify the archive, not phishing: drop them.
    per_source: dict[str, set[str]] = {}
    for src in sorted(set(sources)):
        idx = [i for i in sp["train"] if sources[i] == src]
        v = TfidfVectorizer(ngram_range=(1, 2), min_df=5, max_features=60_000).fit(
            [texts[i] for i in idx]
        )
        per_source[src] = set(v.vocabulary_)
    spread = Counter(w for s in per_source.values() for w in s)
    positive = per_source["Nazario"] | per_source["Nigerian_Fraud"]
    vocab = sorted(w for w, c in spread.items() if c >= 2 and not (c == 2 and w not in positive))
    results: dict[str, Any] = {}
    fitted: dict[str, Any] = {}
    cals: dict[str, dict[str, float]] = {}
    xtr = [texts[i] for i in sp["train"]]
    for name, model in {
        "all words": word_model(),
        "only words shared by several archives": word_model(vocab),
    }.items():
        model.fit(xtr, y[sp["train"]])
        fitted[name] = model
        mv = model.decision_function([texts[i] for i in sp["validation"]])
        cals[name] = platt(mv, y[sp["validation"]])
        mt = model.decision_function([texts[i] for i in sp["test"]])
        results[name] = {
            "validation": metrics(y[sp["validation"]], prob(cals[name], mv)),
            "test": metrics(y[sp["test"]], prob(cals[name], mt)),
        }
    # Fixed in advance: ship the shared-word model unless it loses more than 0.01 validation PR-AUC,
    # because the "all words" score is inflated by archive fingerprints.
    shared, full = "only words shared by several archives", "all words"
    gap = results[full]["validation"]["pr_auc"] - results[shared]["validation"]["pr_auc"]
    best = shared if gap <= 0.01 else full
    trec = emails("TREC_07")
    ham = [t for t, v in trec if v == 0]
    rng.shuffle(ham)
    unseen = {}
    for name, model in fitted.items():
        unseen[name] = {
            "honest emails from an archive never seen (TREC 2007) wrongly flagged": flagged(
                prob(cals[name], model.decision_function(ham[:5000]))
            ),
            "advertising spam flagged (not phishing)": flagged(
                prob(cals[name], model.decision_function(adverts))
            ),
        }
    # Train on one kind of fraud only, test on the other: can it recognise a kind never seen?
    keep = [i for i in sp["train"] if sources[i] != "Nigerian_Fraud"]
    probe = word_model(vocab).fit([texts[i] for i in keep], y[keep])
    vk = [i for i in sp["validation"] if sources[i] != "Nigerian_Fraud"]
    pc = platt(probe.decision_function([texts[i] for i in vk]), y[vk])
    nig = [texts[i] for i, s in enumerate(sources) if s == "Nigerian_Fraud"]
    return fitted[best], {
        "version": "email-1.0.0",
        "model": f"TF-IDF words + logistic regression ({best})",
        "label": "phishing or advance-fee fraud email vs. honest email",
        "data": "Phishing Email Curated Datasets (Champa, Rabbi & Zibran), CC BY 4.0",
        "n": len(texts),
        "by_source": dict(Counter(sources)),
        "splits": splits_info(sp, y),
        "calibration": cals[best],
        "candidates": {k: {s: slim(m) for s, m in v.items()} for k, v in results.items()},
        "validation": results[best]["validation"],
        "test": results[best]["test"],
        "unseen": unseen[best]
        | {
            "advance-fee emails caught when trained WITHOUT any": flagged(
                prob(pc, probe.decision_function(nig))
            )
        },
        "unseen_other_candidate": unseen[full if best == shared else shared],
    }


# -------------------------------------------------------------------------------------- jobs


def train_jobs() -> tuple[Any, dict[str, Any]]:
    raw = fetch(
        f"{HF}/victor/real-or-fake-fake-jobposting-prediction/resolve/main/fake_job_postings.csv"
    ).decode("utf-8", "replace")
    texts, y_list, seen = [], [], set()
    for r in csv.DictReader(io.StringIO(raw)):
        # company_profile is left out: fake adverts here simply lack one, an easy giveaway.
        t = fm.job_text(
            " ".join(r.get(k) or "" for k in ("title", "description", "requirements", "benefits"))
        )
        if len(t) > 80 and t not in seen:
            seen.add(t)
            texts.append(t)
            y_list.append(int(r["fraudulent"]))
    y = np.array(y_list)
    groups = fraud_data.groups_of([t[:600] for t in texts], 0.8)
    sp = group_split(groups.tolist(), y_list)
    cands = {
        "words": word_model(c=10),
        "words + characters": make_pipeline(
            make_union(
                TfidfVectorizer(ngram_range=(1, 2), min_df=3, max_features=40_000, sublinear_tf=True),
                TfidfVectorizer(
                    analyzer="char_wb", ngram_range=(3, 5), min_df=5, max_features=40_000,
                    sublinear_tf=True, dtype=np.float32,
                ),
            ),
            LogisticRegression(C=10, max_iter=3000, random_state=SEED),
        ),
    }  # fmt: skip
    results: dict[str, Any] = {}
    cals: dict[str, dict[str, float]] = {}
    for name, model in cands.items():
        model.fit([texts[i] for i in sp["train"]], y[sp["train"]])
        mv = model.decision_function([texts[i] for i in sp["validation"]])
        cals[name] = platt(mv, y[sp["validation"]])
        mt = model.decision_function([texts[i] for i in sp["test"]])
        results[name] = {
            "validation": metrics(y[sp["validation"]], prob(cals[name], mv)),
            "test": metrics(y[sp["test"]], prob(cals[name], mt)),
        }
    best = max(results, key=lambda k: results[k]["validation"]["pr_auc"])
    india = [r for r in fraud_data._rows(fraud_data.INDIA) if r["topic"] == "job_offer"]
    p = prob(cals[best], cands[best].decision_function([fm.job_text(r["text"]) for r in india]))
    scam = np.array([r["label"] == "scam" for r in india])
    return cands[best], {
        "version": "jobs-1.0.0",
        "model": f"TF-IDF {best} + logistic regression",
        "label": "fake job advert vs. real job advert",
        "data": "EMSCAD fake job postings (University of the Aegean), CC0",
        "n": len(texts),
        "splits": splits_info(sp, y),
        "calibration": cals[best],
        "candidates": {k: {s: slim(m) for s, m in v.items()} for k, v in results.items()},
        "validation": results[best]["validation"],
        "test": results[best]["test"],
        "unseen": {
            "short Indian job scams caught (a different kind of text)": flagged(p[scam]),
            "short honest Indian job messages wrongly flagged": flagged(p[~scam]),
        },
    }


# --------------------------------------------------------------------------------- scam type

INDIA_TYPES = {
    "fake_kyc": "financial.banking",
    "fake_bank_otp": "communication.credential_theft",
    "courier_customs": "other.delivery",
    "job_offer": "recruitment.job_offer",
    "electricity_bill": "other.utility",
    "loan_offer": "financial.loan",
    "lottery": "financial.lottery",
}


# Real reported SMS families (Scam Shield, CC BY 4.0) mapped onto Detecto's categories. Left out:
# job_task (mixes honest-looking job offers with task scams), other, charity_health, business_email.
REAL_FAMILIES = {
    "bank_account": "financial.banking",
    "delivery": "other.delivery",
    "utility_telecom": "other.utility",
    "government_tax": "other.impersonation",
    "toll_fine": "other.impersonation",
    "police_legal": "other.impersonation",
    "family_impersonation": "other.impersonation",
    "prize_lottery": "financial.lottery",
    "login_alert": "communication.credential_theft",
    "subscription": "communication.credential_theft",
    "otp_theft": "communication.credential_theft",
    "romance_wrong_number": "other.romance",
    "advance_fee_refund": "financial.advance_fee",
    "investment_crypto": "financial.investment",
    "marketplace_shopping": "other.marketplace",
    "tech_support": "other.tech_support",
    "loan_debt": "financial.loan",
}
REAL_PER_TYPE = 600  # so the big real families (banking: 3,600+) do not drown the rest


def rule_type(text: str) -> str:
    """The scam type the rule layer alone would choose (the baseline to beat)."""
    from app.modules.rules import run_rules

    votes: dict[str, float] = defaultdict(float)
    for rule in {h.rule.id: h.rule for h in run_rules(text)}.values():
        for cat, w in rule.categories.items():
            cat = "recruitment.job_offer" if cat == "recruitment.training_fee" else cat
            votes[cat] += w * rule.weight
    return max(votes, key=lambda k: votes[k]) if votes else "unknown"


def train_scam_type() -> tuple[Any, dict[str, Any]]:
    texts, labels = [], []
    for r in fraud_data._rows(fraud_data.INDIA):
        if r["label"] == "scam" and r["scam_type"] in INDIA_TYPES:
            texts.append(fraud_data.clean(r["text"]))
            labels.append(INDIA_TYPES[r["scam_type"]])
    current = ""
    for ln in (DATASETS / "scam_types_authored.txt").read_text(encoding="utf-8").splitlines():
        if ln.startswith("# "):
            current = ln[2:].strip()
        elif ln.strip():
            texts.append(fraud_data.clean(ln))
            labels.append(current)
    real = [r for r in fraud_data.scamshield("train") if r["label"] == "scam"]
    random.Random(SEED).shuffle(real)  # noqa: S311 - reproducible sample
    taken: Counter[str] = Counter()
    for r in real:
        cat = REAL_FAMILIES.get(r["family"])
        if cat and taken[cat] < REAL_PER_TYPE:
            taken[cat] += 1
            texts.append(fraud_data.clean(r["text"]))
            labels.append(cat)

    def build() -> Any:
        return make_pipeline(
            make_union(
                TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True),
                TfidfVectorizer(
                    analyzer="char_wb", ngram_range=(3, 5), min_df=2, sublinear_tf=True
                ),
            ),
            LogisticRegression(C=10, max_iter=3000, class_weight="balanced", random_state=SEED),
        )

    from sklearn.metrics import f1_score
    from sklearn.model_selection import StratifiedGroupKFold

    groups = fraud_data.groups_of(texts)
    y = np.array(labels)
    pred = np.empty(len(y), dtype=object)
    for tr, te in StratifiedGroupKFold(5, shuffle=True, random_state=SEED).split(texts, y, groups):
        pred[te] = build().fit([texts[i] for i in tr], y[tr]).predict([texts[i] for i in te])
    rules_cv = np.array([rule_type(t) for t in texts], dtype=object)
    model = build().fit(texts, y)

    by_id = {r["id"]: fraud_data.clean(r["text"]) for r in fraud_data._rows(fraud_data.EVAL)}
    ext = fraud_data._rows(EVAL / "india_scam_types.csv")
    xt, yt = [by_id[r["id"]] for r in ext], np.array([r["type"] for r in ext])
    pm = model.predict(xt)
    pr = np.array([rule_type(t) for t in xt], dtype=object)

    def acc(a: np.ndarray, b: np.ndarray) -> float:
        return round(float((a == b).mean()), 4)

    # Real held-out test: Scam Shield's test split, near-copies of any training message removed
    real_test = [
        r for r in fraud_data.load_real_test(texts)
        if r["kind"] == "scam" and r["family"] in REAL_FAMILIES
    ]  # fmt: skip
    xr = [r["text"] for r in real_test]
    yr = np.array([REAL_FAMILIES[r["family"]] for r in real_test])
    pmr = model.predict(xr)
    prr = np.array([rule_type(t) for t in xr], dtype=object)

    return model, {
        "version": "scam-type-1.1.0",
        "model": "TF-IDF words + characters, multinomial logistic regression",
        "label": f"one of {len(set(labels))} scam types",
        "data": "Indian Scam SMS (synthetic, audited, CC BY 4.0) + 160 messages written for Detecto"
        f" + {sum(taken.values()):,} real reported scam SMS (Scam Shield, CC BY 4.0, at most"
        f" {REAL_PER_TYPE} per type)",
        "n": len(texts),
        "by_type": dict(Counter(labels)),
        "cross_validation": {
            "folds": 5,
            "model_accuracy": acc(pred, y),
            "model_macro_f1": round(float(f1_score(y, pred.astype(str), average="macro")), 4),
            "rules_accuracy": acc(rules_cv, y),
            "n": len(texts),
        },
        "unseen": {
            "n": len(yt),
            "model_accuracy": acc(pm, yt),
            "rules_accuracy": acc(pr, yt),
            "either_right": round(float(((pm == yt) | (pr == yt)).mean()), 4),
        },
        "real_unseen": {
            "n": len(yr),
            "model_accuracy": acc(pmr, yr),
            "rules_accuracy": acc(prr, yr),
            "either_right": round(float(((pmr == yr) | (prr == yr)).mean()), 4),
            "per_type": {
                t: {
                    "n": int((yr == t).sum()),
                    "model_recall": round(float((pmr[yr == t] == t).mean()), 3),
                }
                for t in sorted(set(yr))
            },
        },
        "per_type_recall_cv": {
            t: round(float((pred[y == t] == t).mean()), 3) for t in sorted(set(labels))
        },
    }


def main(out: Path) -> None:
    out.mkdir(parents=True, exist_ok=True)
    metas: dict[str, Any] = {}
    for name, fn in {
        "scam_type": train_scam_type, "url": train_url, "jobs": train_jobs, "email": train_email
    }.items():  # fmt: skip
        model, meta = fn()
        path = out / f"{name}.joblib"
        joblib.dump(model, path, compress=3)
        meta |= {
            "components": model_info.describe(model),
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "size_mb": round(path.stat().st_size / 1e6, 2),
            "trained_at": datetime.now(UTC).isoformat(timespec="seconds"),
        }
        metas[name] = meta
        show = {
            k: v for k, v in meta.items() if k not in ("validation", "test", "per_type_recall_cv")
        }
        print(json.dumps(show, indent=1), flush=True)
        if "test" in meta:
            print(name, "TEST", {k: v for k, v in meta["test"].items() if k != "calibration_curve"})
    (out / "meta.json").write_text(json.dumps({"models": metas}, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "models" / "feature_models")
