"""Per-scan analysis context. Modules append signals; fusion turns them into the report.

A Signal is one piece of evidence produced by an actual module output. Fusion, findings,
evidence and explanations are all derived from signals, so every explanation traces back to a
module result.
"""

import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Protocol


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


@dataclass
class Signal:
    module: str  # e.g. "text.rules", "text.model", "url.lexical", "threat_intel"
    kind: str  # "verified_external" | "model_inference" | "rule_match"
    group: str  # findings are grouped by this key
    title: str
    reason: str
    source: str
    strength: float  # 0..1 contribution to the heuristic risk score
    confidence: float  # 0..1
    severity: str
    modality: str
    input_id: str | None = None
    categories: dict[str, float] = field(default_factory=dict)
    floor: float | None = None  # hard-evidence minimum risk score
    external: str | None = None  # external evidence tier: "weak" | "moderate" | "strong"
    timestamp: str = field(default_factory=now_iso)
    id: str = ""


@dataclass
class Span:
    input_id: str
    start: int
    end: int
    label: str
    weight: float


@dataclass
class EntityRef:
    type: str
    value: str
    input_ids: set[str] = field(default_factory=set)


class ProgressFn(Protocol):
    def __call__(self, stage: str, p: float, detail: str | None = None) -> None: ...


@dataclass
class AnalysisContext:
    settings: Any
    blocklist: list[dict[str, str]] = field(default_factory=list)
    signals: list[Signal] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    transmissions: list[dict[str, str]] = field(default_factory=list)
    spans: list[Span] = field(default_factory=list)
    contributions: list[dict[str, Any]] = field(default_factory=list)
    module_outputs: dict[str, Any] = field(default_factory=dict)
    model_versions: dict[str, str] = field(default_factory=dict)
    timings: dict[str, float] = field(default_factory=dict)
    entities: dict[tuple[str, str], EntityRef] = field(default_factory=dict)
    model_confidences: list[float] = field(default_factory=list)
    fraud_probabilities: list[float] = field(default_factory=list)  # calibrated, short texts
    progress: ProgressFn | None = None
    _lock: threading.Lock = field(default_factory=threading.Lock)
    _stage: str = "queued"
    _p: float = 0.0

    def step(self, stage: str, p: float, detail: str | None = None) -> None:
        """Advance the visible progress; `detail` is a short user-facing note (no content)."""
        self._stage, self._p = stage, p
        if self.progress:
            self.progress(stage, p, detail)

    def note(self, detail: str, p: float | None = None) -> None:
        """Update the user-facing detail (and optionally progress) within the current stage."""
        if p is not None:
            self._p = max(self._p, p)
        if self.progress:
            self.progress(self._stage, self._p, detail)

    def add_signal(self, signal: Signal) -> Signal:
        with self._lock:
            signal.id = f"ev-{len(self.signals) + 1}"
            self.signals.append(signal)
        return signal

    def limit(self, text: str) -> None:
        with self._lock:
            if text not in self.limitations:
                self.limitations.append(text)

    def transmit(self, service: str, what: str) -> None:
        with self._lock:
            entry = {"service": service, "what": what, "when": now_iso()}
            if not any(t["service"] == service and t["what"] == what for t in self.transmissions):
                self.transmissions.append(entry)

    def output(self, module: str, input_id: str | None, data: Any) -> None:
        key = f"{module}:{input_id}" if input_id else module
        with self._lock:
            self.module_outputs[key] = data

    def entity(self, etype: str, value: str, input_id: str) -> None:
        key = (etype, value.lower())
        with self._lock:
            ref = self.entities.setdefault(key, EntityRef(etype, value))
            ref.input_ids.add(input_id)

    def timed(self, name: str) -> "_Timer":
        return _Timer(self, name)


class _Timer:
    def __init__(self, ctx: AnalysisContext, name: str) -> None:
        self.ctx, self.name = ctx, name

    def __enter__(self) -> None:
        self.t0 = time.perf_counter()

    def __exit__(self, *_exc: object) -> None:
        elapsed = (time.perf_counter() - self.t0) * 1000
        self.ctx.timings[self.name] = round(self.ctx.timings.get(self.name, 0) + elapsed, 2)
