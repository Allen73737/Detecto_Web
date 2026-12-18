"""Read the real settings out of a fitted model, so the report's model cards cannot drift from code.

Walks pipelines, feature unions and plain dicts of models and lists, for every part, its class and
the settings that differ from scikit-learn's defaults, plus learned sizes (vocabulary, weights).
"""

import inspect
from typing import Any

import numpy as np

SKIP = {"dtype", "vocabulary", "verbose", "n_jobs", "memory", "copy"}


def _changed(est: Any) -> dict[str, Any]:
    sig = inspect.signature(type(est).__init__)
    out: dict[str, Any] = {}
    for name, value in est.get_params(deep=False).items():
        default = (
            sig.parameters[name].default if name in sig.parameters else inspect.Parameter.empty
        )
        if name in SKIP or hasattr(value, "get_params") or isinstance(value, list | dict):
            continue
        if default is inspect.Parameter.empty or value != default:
            out[name] = list(value) if isinstance(value, tuple) else value
    return out


def _learned(est: Any) -> dict[str, Any]:
    out: dict[str, Any] = {}
    if hasattr(est, "vocabulary_"):
        out["vocabulary_size"] = len(est.vocabulary_)
    if hasattr(est, "coef_"):
        out["weights"] = int(np.asarray(est.coef_).size + np.asarray(est.intercept_).size)
        if getattr(est, "classes_", None) is not None and len(est.classes_) > 2:
            out["classes"] = len(est.classes_)
    if hasattr(est, "n_iter_") and hasattr(est, "_predictors"):  # histogram gradient boosting
        out["trees"] = int(sum(len(p) for p in est._predictors))
        out["features_in"] = int(est.n_features_in_)
    return out


def describe(model: Any, prefix: str = "") -> list[dict[str, Any]]:
    """One entry per component: {"part", "type", "settings", "learned"}."""
    if isinstance(model, dict):
        return [d for k, v in model.items() for d in describe(v, f"{prefix}{k}/")]
    steps = getattr(model, "steps", None)
    if steps is not None:  # Pipeline
        return [d for name, step in steps for d in describe(step, prefix)]
    parts = getattr(model, "transformer_list", None)
    if parts is not None:  # FeatureUnion
        return [d for name, step in parts for d in describe(step, prefix)]
    return [
        {
            "part": prefix.rstrip("/") or "-",
            "type": type(model).__name__,
            "settings": _changed(model),
            "learned": _learned(model),
        }
    ]
