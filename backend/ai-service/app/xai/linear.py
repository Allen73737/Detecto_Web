"""Exact per-feature contributions for linear text models.

For a linear model on TF-IDF features, the decision value is b + sum_j w_j * x_j, so
w_j * x_j is the exact additive contribution of feature j (log-odds scale for logistic
regression). This equals Linear SHAP under a zero-baseline, independent-features assumption.
"""

import re
from dataclasses import dataclass
from typing import Any

import numpy as np


@dataclass
class TokenContribution:
    feature: str
    contribution: float


def linear_contributions(
    vectorizer: Any, clf: Any, text: str, top_k: int = 12
) -> list[TokenContribution]:
    if not hasattr(clf, "coef_"):
        return []
    x = vectorizer.transform([text])
    coef = np.asarray(clf.coef_).ravel()
    row = x.tocoo()
    names = vectorizer.get_feature_names_out()
    contribs = [
        TokenContribution(str(names[j]), float(coef[j] * v))
        for j, v in zip(row.col, row.data, strict=True)
    ]
    contribs.sort(key=lambda c: abs(c.contribution), reverse=True)
    return contribs[:top_k]


def locate_feature(text: str, feature: str, limit: int = 3) -> list[tuple[int, int]]:
    """Find character spans of a word/bigram feature in the original text."""
    words = [re.escape(w) for w in feature.split()]
    if not words:
        return []
    pattern = re.compile(r"(?<!\w)" + r"\W+".join(words) + r"(?!\w)", re.IGNORECASE)
    return [(m.start(), m.end()) for m in pattern.finditer(text)][:limit]
