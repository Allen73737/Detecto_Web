"""Calibrated fraud model for short messages (label: fraud vs not fraud, adverts are NOT fraud).

Where it comes from, best first:
  models/fraud_model/       the released bundle (scripts/download_fraud_model.py): whichever of the
                            baseline, fine-tuned DistilBERT (int8 ONNX) or their ensemble won the
                            fixed selection rule
  models/fraud_baseline.*   TF-IDF + logistic regression trained locally / in the Docker build

All turn a raw margin into a probability with Platt scaling fitted on held-out messages, so
"0.8" means "about 8 in 10 similar messages were fraud" for text like the calibration data. That
only holds for short messages, so nothing is returned for long documents or unsupported scripts.
"""

import hashlib
import json
import logging
import re
import threading
import unicodedata
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.modules.normalise import normalise

logger = logging.getLogger("detecto.fraud_model")

MAX_TOKENS = 128
MIN_WORDS = 4
MAX_WORDS = 120  # longer text is a document, outside what the model was calibrated on
WINDOW_WORDS = 70
MAX_WINDOWS = 12
MAX_OCCLUSIONS = 24


@dataclass
class FraudModel:
    version: str
    name: str
    margins: Callable[[list[str]], np.ndarray]
    a: float
    b: float
    meta: dict[str, Any]

    def probabilities(self, texts: list[str]) -> np.ndarray:
        """Calibrated fraud probability of each text, read after undoing disguises (normalise)."""
        z = np.clip(self.a * self.margins([normalise(t) for t in texts]) + self.b, -60, 60)
        return np.asarray(1 / (1 + np.exp(-z)))

    def probability(self, text: str) -> float:
        return float(self.probabilities([_squash(text)])[0])

    def influential_phrases(self, text: str, top: int = 5) -> list[tuple[str, float, int, int]]:
        """Occlusion: remove each phrase in turn and see how far the fraud log-odds drop.

        Works for any model, and answers "which words made it say fraud?" directly. Returns
        (phrase, drop in log-odds, start, end), largest first.
        """
        words = [(m.start(), m.end()) for m in re.finditer(r"\S+", text)]
        if len(words) < MIN_WORDS:
            return []
        step = max(2, -(-len(words) // MAX_OCCLUSIONS))
        spans = [
            (words[i][0], words[min(i + step, len(words)) - 1][1])
            for i in range(0, len(words), step)
        ]
        variants = [_squash(text[:s] + " " + text[e:]) for s, e in spans]
        z = self.a * self.margins([normalise(v) for v in (_squash(text), *variants)])
        drops = [(text[s:e], float(z[0] - v), s, e) for (s, e), v in zip(spans, z[1:], strict=True)]
        return sorted((d for d in drops if d[1] > 0.1), key=lambda d: -d[1])[:top]


def _squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def word_count(text: str) -> int:
    return len(text.split())


def supported_script(text: str) -> bool:
    """Training text is Latin script (English, Hinglish, romanised) and Devanagari."""
    letters = [c for c in text[:2000] if c.isalpha()]
    if not letters:
        return False
    ok = sum(unicodedata.name(c, "").startswith(("LATIN", "DEVANAGARI")) for c in letters)
    return ok / len(letters) >= 0.7


def windows(text: str) -> list[str]:
    """Message-sized pieces of a long document (for a warning signal, not a probability)."""
    words = text.split()
    if len(words) <= MAX_WORDS:
        return [text]
    starts = list(range(0, len(words), WINDOW_WORDS))
    if len(starts) > MAX_WINDOWS:  # spread evenly over the document
        starts = [
            starts[round(i * (len(starts) - 1) / (MAX_WINDOWS - 1))] for i in range(MAX_WINDOWS)
        ]
    return [" ".join(words[s : s + WINDOW_WORDS]) for s in starts]


def _sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _build(meta: dict[str, Any], margins: Callable[[list[str]], np.ndarray]) -> FraudModel:
    cal = meta["calibration"]
    return FraudModel(
        meta["version"], meta["model"], margins, float(cal["a"]), float(cal["b"]), meta
    )


class ChecksumMismatch(Exception):
    pass


def _verified(path: Path, expected: str) -> Path:
    if _sha256(path) != expected:  # never load an artifact we did not produce
        raise ChecksumMismatch(path.name)
    return path


def _onnx_margins(model: Path, tokenizer: Path) -> Callable[[list[str]], np.ndarray]:
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tok = Tokenizer.from_file(str(tokenizer))
    tok.enable_truncation(MAX_TOKENS)
    tok.enable_padding()
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    sess = ort.InferenceSession(str(model), opts, providers=["CPUExecutionProvider"])

    def margins(texts: list[str]) -> np.ndarray:
        out = []
        for i in range(0, len(texts), 16):
            enc = tok.encode_batch(texts[i : i + 16])
            logits = sess.run(
                None,
                {
                    "input_ids": np.array([e.ids for e in enc], dtype=np.int64),
                    "attention_mask": np.array([e.attention_mask for e in enc], dtype=np.int64),
                },
            )[0]
            out.append(logits[:, 1] - logits[:, 0])
        return np.concatenate(out)

    return margins


def _joblib_margins(path: Path) -> Callable[[list[str]], np.ndarray]:
    import joblib

    pipe = joblib.load(path)  # a pickle: only reached after the checksum check
    return lambda texts: np.asarray(pipe.decision_function(texts))


def _members_margins(
    folder: Path, members: list[dict[str, Any]]
) -> Callable[[list[str]], np.ndarray]:
    """Equal-weight mean of each member's calibrated log-odds (every file checksum-verified)."""
    parts: list[tuple[Callable[[list[str]], np.ndarray], float, float]] = []
    for m in members:
        if m["type"] == "joblib":
            fn = _joblib_margins(_verified(folder / m["file"], m["sha256"]))
        elif m["type"] == "onnx":
            fn = _onnx_margins(
                _verified(folder / m["file"], m["sha256"]),
                _verified(folder / m["tokenizer"], m["tokenizer_sha256"]),
            )
        else:
            raise ValueError(f"unknown member type {m['type']}")
        parts.append((fn, float(m["calibration"]["a"]), float(m["calibration"]["b"])))
    if not parts:
        raise ValueError("bundle has no members")

    def margins(texts: list[str]) -> np.ndarray:
        return np.asarray(sum(a * fn(texts) + b for fn, a, b in parts) / len(parts))

    return margins


def _load_bundle(folder: Path) -> FraudModel | None:
    """The released bundle (scripts/download_fraud_model.py): baseline, transformer or ensemble."""
    meta_path = folder / "meta.json"
    if not meta_path.exists():
        return None
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    if "members" in meta:  # v5+: any number of models, averaged on the calibrated log-odds scale
        return _build(meta, _members_margins(folder, meta["members"]))
    kind = meta["kind"]
    if kind == "baseline":
        return _build(meta, _joblib_margins(_verified(folder / "baseline.joblib", meta["sha256"])))
    tf = _onnx_margins(
        _verified(folder / "model.onnx", meta["transformer_sha256"]),
        _verified(folder / "tokenizer.json", meta["tokenizer_sha256"]),
    )
    if kind == "transformer":
        return _build(meta, tf)
    lr = _joblib_margins(_verified(folder / "baseline.joblib", meta["baseline_sha256"]))
    la, lb = meta["baseline_calibration"]["a"], meta["baseline_calibration"]["b"]
    ta, tb = meta["transformer_calibration"]["a"], meta["transformer_calibration"]["b"]
    return _build(meta, lambda t: (la * lr(t) + lb + ta * tf(t) + tb) / 2)


def _load_local_baseline(models_dir: Path) -> FraudModel | None:
    """Fallback trained on this machine or in the Docker build (training/train_fraud_model.py)."""
    art, meta_path = models_dir / "fraud_baseline.joblib", models_dir / "fraud_baseline_meta.json"
    if not (art.exists() and meta_path.exists()):
        return None
    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    return _build(meta, _joblib_margins(_verified(art, meta["sha256"])))


_lock = threading.Lock()
_cache: dict[str, FraudModel | None] = {}


def load_fraud_model(models_dir: Path) -> FraudModel | None:
    key = str(models_dir)
    with _lock:
        if key not in _cache:
            try:
                _cache[key] = _load_bundle(models_dir / "fraud_model") or _load_local_baseline(
                    models_dir
                )
            except ChecksumMismatch as exc:
                logger.error("fraud model checksum mismatch (%s); refusing to load it", exc)
                _cache[key] = None
            except Exception as exc:  # noqa: BLE001 - a broken artifact must not stop the service
                logger.error("fraud model failed to load: %s", type(exc).__name__)
                _cache[key] = None
        return _cache[key]


def reset_cache() -> None:
    with _lock:
        _cache.clear()
