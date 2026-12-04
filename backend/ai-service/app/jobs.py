"""In-memory job store. The gateway owns persistence; jobs here live only until fetched
(and are purged after 15 minutes regardless)."""

import hashlib
import json
import logging
import threading
import time
import uuid
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.config import Settings
from app.pipeline import run_pipeline
from app.schemas.report import Report

logger = logging.getLogger("detecto.jobs")
JOB_TTL_S = 15 * 60


@dataclass
class Job:
    id: str
    stage: str = "queued"
    progress: float = 0.0
    detail: str | None = None
    report: Report | None = None
    error: str | None = None
    created: float = field(default_factory=time.time)


def content_key(
    text: str | None, files: list[tuple[str, bytes]], blocklist: list[dict[str, str]]
) -> str:
    """Fingerprint of exactly what was submitted. Only this hash is kept, never the content."""
    h = hashlib.sha256()
    h.update(b"text|" + hashlib.sha256((text or "").encode("utf-8", "replace")).digest())
    for data in sorted(hashlib.sha256(f[1]).digest() for f in files):
        h.update(b"|file|" + data)
    h.update(b"|blocklist|" + json.dumps(blocklist, sort_keys=True).encode())
    return h.hexdigest()


class ResultCache:
    """Identical submissions within the TTL reuse the earlier report (the same viral scam is
    checked again and again). Inconclusive results are never cached, so a transient failure is
    retried. Bounded LRU; held in memory only."""

    def __init__(self, max_entries: int = 500) -> None:
        self._items: OrderedDict[str, tuple[float, Report]] = OrderedDict()
        self._lock = threading.Lock()
        self._max = max_entries
        self.hits = 0
        self.misses = 0

    def get(self, key: str, ttl_s: float) -> tuple[Report, float] | None:
        with self._lock:
            hit = self._items.get(key)
            if hit is None or ttl_s <= 0 or time.time() - hit[0] > ttl_s:
                if hit is not None:
                    del self._items[key]
                self.misses += 1
                return None
            self._items.move_to_end(key)
            self.hits += 1
            return hit[1], hit[0]

    def put(self, key: str, report: Report) -> None:
        if report.verdict == "inconclusive":
            return
        with self._lock:
            self._items[key] = (time.time(), report)
            self._items.move_to_end(key)
            while len(self._items) > self._max:
                self._items.popitem(last=False)

    def clear(self) -> None:
        with self._lock:
            self._items.clear()

    def stats(self) -> dict[str, int]:
        with self._lock:
            return {"entries": len(self._items), "hits": self.hits, "misses": self.misses}


def reuse(report: Report, cached_at: float, retention_hours: float) -> Report:
    """A fresh copy of a cached report: new id and timestamps, with the reuse stated openly."""
    now = datetime.now(UTC)
    age_min = max(0, round((time.time() - cached_at) / 60))
    note = (
        "This exact content was checked "
        + ("less than a minute" if age_min < 1 else f"{age_min} minute(s)")
        + " ago, so that result was reused instead of analysing it again."
    )
    copy = report.model_copy(deep=True)
    copy.id = str(uuid.uuid4())
    copy.created_at = now.isoformat()
    copy.expires_at = (now + timedelta(hours=retention_hours)).isoformat()
    copy.limitations = [note, *copy.limitations]
    copy.technical.timings = {**copy.technical.timings, "cache_hit": 1.0}
    return copy


class JobStore:
    def __init__(self, workers: int = 4) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="scan")
        self.cache = ResultCache()

    def submit(
        self,
        settings: Settings,
        text: str | None,
        files: list[tuple[str, bytes]],
        blocklist: list[dict[str, str]],
        retention_hours: float,
    ) -> str:
        job = Job(id=str(uuid.uuid4()))
        with self._lock:
            self._purge()
            self._jobs[job.id] = job

        key = content_key(text, files, blocklist)
        cached = self.cache.get(key, settings.result_cache_ttl_s)
        if cached is not None:
            job.report = reuse(cached[0], cached[1], retention_hours)
            job.stage, job.progress = "done", 1.0
            return job.id

        def progress(stage: str, p: float, detail: str | None = None) -> None:
            job.stage, job.progress, job.detail = stage, max(job.progress, p), detail

        def work() -> None:
            try:
                job.report = run_pipeline(
                    settings, text, files, blocklist, retention_hours, progress
                )
                if settings.result_cache_ttl_s > 0:
                    self.cache.put(key, job.report)
                job.stage, job.progress = "done", 1.0
            except Exception as exc:  # noqa: BLE001 - never leak details to clients
                logger.error("scan failed: %s", type(exc).__name__)
                job.stage, job.error = "failed", "The analysis failed unexpectedly."

        self._pool.submit(work)
        return job.id

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            return self._jobs.get(job_id)

    def delete(self, job_id: str) -> None:
        with self._lock:
            self._jobs.pop(job_id, None)

    def _purge(self) -> None:
        cutoff = time.time() - JOB_TTL_S
        for jid in [j for j, job in self._jobs.items() if job.created < cutoff]:
            del self._jobs[jid]

    def stats(self) -> dict[str, Any]:
        with self._lock:
            return {
                "active": sum(1 for j in self._jobs.values() if j.stage not in ("done", "failed")),
                "held": len(self._jobs),
                "resultCache": self.cache.stats(),
            }


jobs = JobStore()
