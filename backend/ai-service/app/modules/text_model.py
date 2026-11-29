"""Loads the trained text classifier produced by training/train_text_model.py.

The artifact is only loaded if its SHA-256 matches the metadata written at training time
(joblib files are pickles and must never be loaded from untrusted sources).
"""

import hashlib
import json
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

logger = logging.getLogger("detecto.text_model")


@dataclass
class TextModel:
    version: str
    vectorizer: Any
    clf: Any
    calibrator: Any | None
    meta: dict[str, Any]

    def score(self, text: str) -> float:
        """Calibrated spam-likeness score in [0, 1] (calibrated on the SMS spam validation set)."""
        x = self.vectorizer.transform([text])
        if self.calibrator is not None:
            decision = np.asarray(self.clf.decision_function(x)).reshape(-1, 1)
            return float(self.calibrator.predict_proba(decision)[0, 1])
        return float(self.clf.predict_proba(x)[0, 1])


_lock = threading.Lock()
_cache: dict[str, TextModel | None] = {}


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_text_model(models_dir: Path) -> TextModel | None:
    key = str(models_dir)
    with _lock:
        if key in _cache:
            return _cache[key]
        model: TextModel | None = None
        meta_path = models_dir / "text_model_meta.json"
        art_path = models_dir / "text_model.joblib"
        if meta_path.exists() and art_path.exists():
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            if _sha256(art_path) != meta.get("sha256"):
                logger.error("text model checksum mismatch; refusing to load")
            else:
                import joblib

                bundle = joblib.load(art_path)
                model = TextModel(
                    meta["version"],
                    bundle["vectorizer"],
                    bundle["clf"],
                    bundle.get("calibrator"),
                    meta,
                )
        _cache[key] = model
        return model


def reset_cache() -> None:
    with _lock:
        _cache.clear()
