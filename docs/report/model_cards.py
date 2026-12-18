"""Model cards for the report, generated from the training-result JSON files (never typed by hand).

Each card: what the model is, its architecture and size, every training setting, the data and how
it was split, training time and hardware, calibration, all measured results with confusion
matrices, speed, and its known limits. `cards_markdown(data)` returns report-markdown lines.
"""

from typing import Any

# Facts about the pre-trained starting points (from their published model configurations).
BASES = {
    "distilbert-base-uncased": (
        "DistilBERT, English, lower-cased (Sanh et al., 2019; Hugging Face)",
        "6 transformer layers, hidden size 768, 12 attention heads, WordPiece vocabulary of "
        "30,522; a smaller copy of BERT made by knowledge distillation",
    ),
    "distilbert-base-multilingual-cased": (
        "DistilBERT, multilingual, cased (104 languages; Hugging Face)",
        "6 transformer layers, hidden size 768, 12 attention heads, WordPiece vocabulary of "
        "119,547 shared by 104 languages",
    ),
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2": (
        "Multilingual MiniLM L12 (Reimers & Gurevych, 2020; sentence-transformers)",
        "12 transformer layers, hidden size 384, 12 attention heads, SentencePiece vocabulary of "
        "250,002 (from XLM-RoBERTa); trained to give similar vectors to sentences with the same "
        "meaning in 50+ languages",
    ),
}
FEATURE_TITLES = {
    "url": "Link model",
    "email": "Email model",
    "jobs": "Job-advert model",
    "scam_type": "Scam-type model",
}
LIMITS = {
    "spam": "Trained on UK/Singapore SMS from 2000-2012; marks adverts as spam, which is not fraud.",
    "fraud": "Only for short messages (4-120 words) in Latin or Devanagari script; a probability "
    "is not given for long documents. Brands never seen in training are flagged more often.",
    "url": "Looks only at the link text, never the page. Official and government sites are "
    "skipped by the service. It warns only above its high-precision threshold.",
    "email": "English emails; needs a body of 15+ words. Advance-fee emails written very "
    "differently from its training archives are mostly missed.",
    "jobs": "Long English job adverts (60+ words); misses about half the fake adverts, so a miss "
    "is never shown as proof the job is genuine.",
    "scam_type": "Only names the type after a scam signal exists; never decides fraud on its own. "
    "Types with few examples (loan, marketplace) are often wrong.",
}


def _f(v: Any, d: int = 3) -> str:
    if isinstance(v, float):
        return f"{v:.{d}f}"
    if isinstance(v, int):
        return f"{v:,}"
    return "-" if v is None else str(v)


def _row(cells: list[str]) -> str:
    return "| " + " | ".join(c.replace("|", "/") for c in cells) + " |"


def _table(rows: list[list[str]]) -> list[str]:
    return [_row(rows[0]), _row(["---"] * len(rows[0])), *(_row(r) for r in rows[1:]), ""]


def _metrics_table(parts: dict[str, dict[str, Any] | None]) -> list[str]:
    rows = [["Data", "Count", "Prec.", "Recall", "F1", "PR-AUC", "Brier", "TN / FP / FN / TP"]]
    for name, m in parts.items():
        if not m:
            continue
        cm = m.get("confusion_matrix") or {}
        rows.append(
            [name, _f(m.get("n")), _f(m.get("precision")), _f(m.get("recall")), _f(m.get("f1")),
             _f(m.get("pr_auc")), _f(m.get("brier"), 4),
             " / ".join(_f(cm.get(k)) for k in ("tn", "fp", "fn", "tp")) if cm else "-"]
        )  # fmt: skip
    return _table(rows) if len(rows) > 1 else []


def _components(comps: list[dict[str, Any]] | None) -> str:
    if not comps:
        return "-"
    out = []
    for c in comps:
        settings = ", ".join(f"{k}={v}" for k, v in c["settings"].items())
        learned = ", ".join(f"{k.replace('_', ' ')} {_f(v)}" for k, v in c["learned"].items())
        part = "" if c["part"] == "-" else f"[{c['part']}] "
        out.append(f"{part}{c['type']}({settings})" + (f" -> {learned}" if learned else ""))
    return "; ".join(out)


def _rate(v: dict[str, Any] | None) -> str:
    return f"{v['flagged']:,} of {v['n']:,} ({v['rate']:.1%})" if v else "-"


def _data_line(d: dict[str, Any] | None) -> str:
    if not d:
        return "-"
    sp = d.get("splits") or {}
    parts = ", ".join(f"{k} {_f(v['n'])}" for k, v in sp.items())
    return f"{_f(d['n'])} messages ({_f(d['fraud'])} fraud) after cleaning; splits: {parts}; {d.get('split_method', '')}"


def _fraud_card(
    key: str, m: dict[str, Any], title: str, sizes: dict[str, float] | None = None
) -> list[str]:
    tr = m.get("training") or {}
    base = BASES.get(m.get("base_model", ""))
    rows = [["Item", "Detail"], ["Version", m["version"]], ["What it does",
            "Gives the probability that a short message is fraud (1 = fraud, 0 = everything else, "
            "adverts included)"]]  # fmt: skip
    if base:
        rows += [
            ["Starting model", f"{base[0]} - `{m['base_model']}`"],
            ["Architecture", base[1] + "; a 2-way classification layer is added on top"],
            ["Parameters", f"{_f(m.get('parameters'))} (all fine-tuned)"],
            ["Training settings",
             f"{tr.get('epochs')} epochs, batch size {tr.get('batch_size')}, learning rate "
             f"{tr.get('learning_rate')}, {tr.get('optimiser')}, gradient clipping 1.0, "
             f"inputs cut to {tr.get('max_tokens')} tokens, seed 42; the epoch with the best "
             "validation PR-AUC is kept"],
            ["Per-epoch history", "; ".join(
                f"epoch {h['epoch']}: training loss {h['train_loss']}, validation PR-AUC "
                f"{h['validation_pr_auc']}" for h in tr.get("history", []))],
            ["Export", "ONNX (opset 17), then dynamic int8 quantisation with ONNX Runtime"],
            ["Training time", f"{_f(tr.get('seconds'))} seconds on a free GitHub Actions runner "
             "(4 CPU cores, 16 GB RAM, no GPU)"],
        ]  # fmt: skip
    elif m.get("members"):
        rows.append(["Members", ", ".join(f"{x['name']} ({x['version']})" for x in m["members"])])
        rows.append(["How members are combined", "Each member's margin is turned into calibrated "
                     "log-odds with its own Platt scaling; the log-odds are averaged with equal, "
                     "fixed weights; the average is calibrated once more"])  # fmt: skip
    else:
        rows += [
            ["Components (read from the trained file)", _components(m.get("components"))],
            ["Training time", f"{_f(m.get('fit_seconds'), 1)} seconds"],
        ]
    cal = m.get("calibration") or {}
    rows += [
        ["Training data", _data_line(m.get("data"))],
        ["Calibration", f"{cal.get('method', '-')}: p = sigmoid({_f(cal.get('a'), 4)} x margin "
         f"{'-' if cal.get('b', 0) < 0 else '+'} {_f(abs(cal.get('b', 0)), 4)})"],
        ["Speed (CPU)", f"{m['latency_ms']['single_median']} ms for one message; "
         f"{m['latency_ms']['per_message_in_batch']} ms per message in a batch"],
        ["Trained", f"{m.get('trained_at', '-')} on {m.get('hardware', {}).get('platform', '-')}"],
        ["Known limits", LIMITS["fraud"]],
    ]  # fmt: skip
    if m.get("size_mb"):
        rows.insert(-3, ["Size", f"{_f(m['size_mb'], 1)} MB (int8 ONNX file)"])
    elif m.get("members") and sizes:
        mb = sum(sizes.get(x["name"], 0) for x in m["members"])
        rows.insert(-3, ["Size", f"{mb:.1f} MB of transformer files plus the small TF-IDF file "
                         "(download about 123 MB compressed)"])  # fmt: skip
    out = [f"### {title}", "", *_table(rows)]
    out += [f"Results of {m['version']} at threshold 0.5. Validation was used for calibration and "
            "choosing; Test is the held-out split; Indian set is the separate Indian test set; Real "
            "SMS is Scam Shield's real test split with near-copies of training messages removed.", ""]
    out += _metrics_table({
        "Validation": m.get("validation"),
        "Test": m.get("test"),
        "Indian set": m.get("india"),
        "Real SMS": m.get("real_test"),
    })  # fmt: skip
    if m.get("real_test_by_kind"):
        k = m["real_test_by_kind"]
        out += [f"On the real-SMS test it caught {_rate(k.get('scam'))} real scams and wrongly "
                f"flagged {_rate(k.get('spam'))} real adverts and {_rate(k.get('safe'))} "
                "real personal messages.", ""]  # fmt: skip
    return out


def _feature_card(key: str, m: dict[str, Any]) -> list[str]:
    title = FEATURE_TITLES[key]
    rows = [
        ["Item", "Detail"],
        ["Version", m["version"]],
        ["Method", m["model"]],
        ["Label", m.get("label", "-")],
        ["Components (read from the trained file)", _components(m.get("components"))],
        ["Training data", m.get("data", "-")],
        ["Examples", _f(m.get("n"))],
    ]
    if m.get("splits"):
        rows.append(["Splits", ", ".join(f"{k} {_f(v['n'] if isinstance(v, dict) else v)}"
                                         for k, v in m["splits"].items())])  # fmt: skip
    if m.get("calibration"):
        c = m["calibration"]
        rows.append(["Calibration", f"Platt scaling on validation: a = {_f(c.get('a'), 4)}, "
                     f"b = {_f(c.get('b'), 4)}"])  # fmt: skip
    if m.get("warn_at"):
        rows.append(["Warning threshold", f"{m['warn_at']} (lowest with validation precision >= 0.97)"])
    if m.get("candidates"):
        rows.append(["Candidates compared (validation PR-AUC)", "; ".join(
            f"{n}: {_f((v.get('validation') or v).get('pr_auc'))}" for n, v in m["candidates"].items())])
    rows += [
        ["Size", f"{m.get('size_mb')} MB"],
        ["Trained", m.get("trained_at", "-")],
        ["Known limits", LIMITS[key]],
    ]  # fmt: skip
    out = [f"### {title}", "", *_table(rows)]
    if key == "scam_type":
        cv, un = m["cross_validation"], m["unseen"]
        res = [["Test", "Messages", "Model right", "Rules alone right"],
               ["5-fold grouped cross-validation", _f(cv["n"]), _f(cv["model_accuracy"]),
                _f(cv["rules_accuracy"])],
               ["Unseen Indian scams", _f(un["n"]), _f(un["model_accuracy"]), _f(un["rules_accuracy"])]]
        if m.get("real_unseen"):
            r = m["real_unseen"]
            res.append(["Unseen real reported scams (Scam Shield test)", _f(r["n"]),
                        _f(r["model_accuracy"]), _f(r["rules_accuracy"])])
        out += _table(res)  # fmt: skip
        if m.get("real_unseen"):
            out += _table([["Scam type", "Real test messages", "Model found the right type"]] + [
                [t, _f(v["n"]), f"{v['model_recall']:.0%}"]
                for t, v in m["real_unseen"]["per_type"].items()])  # fmt: skip
        return out
    out += _metrics_table({"Validation": m.get("validation"), "Test": m.get("test")})
    if m.get("unseen"):
        out += _table([["Test on data from a source it never saw", "Flagged"]]
                      + [[k, _rate(v)] for k, v in m["unseen"].items()])  # fmt: skip
    return out


def cards_markdown(data: dict[str, Any]) -> list[str]:
    out: list[str] = []
    spam = data.get("spam")
    if spam:
        t = spam["test_metrics"]
        ds = spam["dataset"]
        out += ["### Spam model", "", *_table([
            ["Item", "Detail"], ["Version", spam["version"]],
            ["Method", "TF-IDF word n-grams + logistic regression (chosen from several by validation PR-AUC)"],
            ["Label", spam["label_semantics"]],
            ["Training data", f"{ds['name']} ({ds['licence']}), {_f(ds['n_after_dedup'])} messages "
             f"after removing duplicates ({_f(ds['spam'])} spam)"],
            ["Selection rule", spam["selection_rule"]], ["Calibration", spam["calibration"]],
            ["Speed", f"{spam['latency_ms_per_message']} ms per message"],
            ["Trained", f"{spam['trained_at'][:10]} on {spam['hardware']['platform']}"],
            ["Known limits", LIMITS["spam"]]]),  # fmt: skip
            *_metrics_table({"Test": t})]
    tfs = data.get("transformers") or {}
    base = data.get("baseline")
    if base:
        out += _fraud_card("baseline", base, "Fraud model member: TF-IDF + logistic regression")
    names = {"distilbert": "DistilBERT (English)", "distilmbert": "DistilBERT (multilingual)",
             "minilm": "Multilingual MiniLM"}  # fmt: skip
    for k, m in (tfs.get("candidates") or {}).items():
        out += _fraud_card(k, m, f"Fraud model candidate: {names.get(k, k)}")
    shipped = data.get("shipped")
    if shipped:
        sizes = {k: c.get("size_mb", 0) for k, c in (tfs.get("candidates") or {}).items()}
        out += _fraud_card("shipped", shipped, f"Shipped fraud model: {shipped['version']}", sizes)
    for k in FEATURE_TITLES:
        if (data.get("features") or {}).get(k):
            out += _feature_card(k, data["features"][k])
    return out
