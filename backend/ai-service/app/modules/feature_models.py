"""Specialised models: phishing links, phishing emails, fake job adverts and scam type.

Trained by training/train_feature_models.py and released as one bundle that is pinned by SHA-256
(scripts/download_fraud_model.py installs it in models/feature_models/). Every model is optional:
without the bundle the rules and feeds work exactly as before.

The text and number features below are used by BOTH training and the service, so the models always
see input prepared in the same way.
"""

import hashlib
import json
import logging
import re
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.modules.url_features import url_features

logger = logging.getLogger("detecto.feature_models")

NAMES = ("url", "email", "jobs", "scam_type")
MAX_EMAIL_CHARS = 6000
_URL = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)
_ADDRESS = re.compile(r"\S+@\S+")


# ---------------------------------------------------------------------------- shared features


def url_text(url: str) -> str:
    """Link as text. Scheme and "www." are removed: in public data they give the answer away."""
    u = re.sub(r"^[a-z][a-z0-9+.-]*://", "", url.strip().lower())
    return re.sub(r"^www\.", "", u).rstrip("/")[:400]


def url_vector(url: str) -> list[float]:
    """Shape of a link as numbers (no network access)."""
    text = url_text(url)
    host, _, path = text.partition("/")
    try:
        f = url_features(url)
        flags = [f.is_ip_host, f.is_punycode, f.has_at_symbol, f.is_shortener, f.suspicious_tld]
        extra = [
            float(f.subdomain_depth),
            float(len(f.suspicious_tokens)),
            float(bool(f.lookalike_brand)),
        ]
    except ValueError:
        flags, extra = [False] * 5, [0.0] * 3
    digits = sum(c.isdigit() for c in text)
    return [
        float(len(text)), float(len(host)), float(len(path)), float(host.count(".")),
        float(host.count("-")), float(path.count("/")), float(text.count("-")),
        float(text.count("=")), float(text.count("&")), float(text.count("%")),
        float(digits), digits / max(1, len(text)), float(sum(c.isdigit() for c in host)),
        float(max((len(w) for w in re.split(r"\W+", text)), default=0)), float("?" in text),
        *(float(v) for v in flags), *extra,
    ]  # fmt: skip


def email_text(subject: str, body: str) -> str:
    """Email as text, without addresses, links or exact numbers (they identify the archive)."""
    t = f"{subject} \n {body}"[: MAX_EMAIL_CHARS * 2].lower()
    t = _ADDRESS.sub(" emailaddr ", _URL.sub(" weblink ", t))
    t = re.sub(r"<[^>]{1,300}>", " ", t)
    t = re.sub(r"[\d\u2022]+", "0", t)  # real digits, or digits masked by redaction
    return re.sub(r"\s+", " ", t).strip()[:MAX_EMAIL_CHARS]


def job_text(text: str) -> str:
    t = re.sub(r"#?(?:url|email|phone)_[0-9a-f]+#?", " ", text.lower())
    t = _ADDRESS.sub(" emailaddr ", _URL.sub(" weblink ", t))
    return re.sub(r"\s+", " ", re.sub(r"[\d\u2022]+", "0", t)).strip()[:8000]


_JOB_WORDS = re.compile(
    r"\b(job|vacanc\w+|salary|ctc|joining|recruit\w*|hiring|candidate|position|interview|resume|"
    r"offer letter|employment|experience|work from home|responsibilit\w+|qualification)\b",
    re.IGNORECASE,
)


def looks_like_job(text: str) -> bool:
    """Several different job words, so that one stray "offer" does not trigger the job model."""
    return len({m.lower() for m in _JOB_WORDS.findall(text)}) >= 3


# ------------------------------------------------------------------------------------ models


@dataclass
class FeatureModel:
    name: str
    version: str
    model: Any
    meta: dict[str, Any]

    def _calibrated(self, margin: float) -> float:
        cal = self.meta["calibration"]
        return float(1 / (1 + np.exp(-np.clip(cal["a"] * margin + cal["b"], -60, 60))))

    def probability(self, value: str) -> float:
        """Calibrated probability for a prepared text, or for a raw link (url model)."""
        if self.name == "url":
            return self._calibrated(float(url_margins(self.model, [value])[0]))
        return self._calibrated(float(self.model.decision_function([value])[0]))

    def top_words(self, value: str, k: int = 5) -> list[str]:
        """Exact word contributions (linear text models)."""
        vec, clf = self.model[0], self.model[-1]
        row = vec.transform([value])
        scores = row.multiply(clf.coef_[0]).tocoo()
        names = vec.get_feature_names_out()
        best = sorted(zip(scores.data, scores.col, strict=True), reverse=True)[:k]
        return [str(names[c]) for v, c in best if v > 0]

    def ranked(self, value: str) -> list[tuple[str, float]]:
        """Scam types, most likely first (scam_type model)."""
        p = self.model.predict_proba([value])[0]
        order = np.argsort(-p)
        return [(str(self.model.classes_[i]), float(p[i])) for i in order]


def _logit(p: np.ndarray) -> np.ndarray:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return np.asarray(np.log(p / (1 - p)))


def url_margins(parts: dict[str, Any], urls: list[str]) -> np.ndarray:
    """Average log-odds of the members present: character model and/or link-shape model."""
    out = []
    if "chars" in parts:
        out.append(np.asarray(parts["chars"].decision_function([url_text(u) for u in urls])))
    if "shape" in parts:
        x = np.array([url_vector(u) for u in urls])
        out.append(_logit(parts["shape"].predict_proba(x)[:, 1]))
    return np.asarray(np.mean(out, axis=0))


_lock = threading.Lock()
_cache: dict[str, dict[str, FeatureModel]] = {}


def load_feature_models(models_dir: Path) -> dict[str, FeatureModel]:
    key = str(models_dir)
    with _lock:
        if key in _cache:
            return _cache[key]
        out: dict[str, FeatureModel] = {}
        folder = models_dir / "feature_models"
        meta_path = folder / "meta.json"
        if meta_path.exists():
            import joblib

            metas = json.loads(meta_path.read_text(encoding="utf-8"))["models"]
            for name in NAMES:
                path = folder / f"{name}.joblib"
                if name not in metas or not path.exists():
                    continue
                if hashlib.sha256(path.read_bytes()).hexdigest() != metas[name]["sha256"]:
                    logger.error("feature model %s: checksum mismatch; refusing to load", name)
                    continue
                try:
                    out[name] = FeatureModel(
                        name, metas[name]["version"], joblib.load(path), metas[name]
                    )
                except Exception as exc:  # noqa: BLE001 - one bad model must not stop the service
                    logger.error("feature model %s failed to load: %s", name, type(exc).__name__)
        _cache[key] = out
        return out


def reset_cache() -> None:
    with _lock:
        _cache.clear()
