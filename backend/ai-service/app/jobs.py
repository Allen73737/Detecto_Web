"""In-memory job store. The gateway owns persistence; jobs here live only until fetched
(and are purged after 15 minutes regardless)."""

import logging
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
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
    report: Report | None = None
    error: str | None = None
    created: float = field(default_factory=time.time)


class JobStore:
    def __init__(self, workers: int = 4) -> None:
        self._jobs: dict[str, Job] = {}
        self._lock = threading.Lock()
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="scan")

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

        def progress(stage: str, p: float) -> None:
            job.stage, job.progress = stage, p

        def work() -> None:
            try:
                job.report = run_pipeline(
                    settings, text, files, blocklist, retention_hours, progress
                )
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
            }


jobs = JobStore()
