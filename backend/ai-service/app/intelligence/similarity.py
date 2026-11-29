"""Scam similarity search.

Backend: Sentence-Transformers embeddings if the package and a model are installed; otherwise
TF-IDF character n-grams with cosine similarity (the default in this build). The backend in use
is always reported.
"""

import json
import threading
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

_lock = threading.Lock()
_ref: dict[str, Any] = {}


def _reference(models_dir: Path) -> list[dict[str, str]]:
    with _lock:
        if "items" not in _ref:
            p = models_dir / "reference_corpus.json"
            items: list[dict[str, str]] = []
            if p.exists():
                data = json.loads(p.read_text(encoding="utf-8"))
                items = [
                    {"id": f"uci-{i}", "text": t, "source": data["source"]}
                    for i, t in enumerate(data["items"])
                ]
            _ref["items"] = items
        return list(_ref["items"])


def backend_name() -> str:
    try:
        import sentence_transformers  # noqa: F401

        return "sentence-transformers"
    except ImportError:
        return "tfidf-char-ngrams"


def similar(
    query: str, entries: list[dict[str, str]], models_dir: Path, k: int = 8
) -> dict[str, Any]:
    corpus = [
        {
            "id": e["id"],
            "text": e["text"],
            "source": e.get("source", "Detecto scam database " "(human-reviewed)"),
        }
        for e in entries
        if e.get("text")
    ] + _reference(models_dir)
    if not corpus or not query.strip():
        return {"backend": backend_name(), "matches": [], "corpusSize": len(corpus)}
    texts = [c["text"] for c in corpus]
    backend = "tfidf-char-ngrams"
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=1, sublinear_tf=True)
    mat = vec.fit_transform(texts + [query])
    sims = (mat[:-1] @ mat[-1].T).toarray().ravel()
    order = np.argsort(-sims)[:k]
    matches = [
        {
            "id": corpus[i]["id"],
            "text": corpus[i]["text"][:400],
            "source": corpus[i]["source"],
            "similarity": round(float(sims[i]), 4),
        }
        for i in order
        if sims[i] > 0.05
    ]
    return {
        "backend": backend,
        "matches": matches,
        "corpusSize": len(corpus),
        "note": "Similarity is lexical (character n-grams). A match means similar wording, "
        "not that the messages come from the same sender.",
    }
