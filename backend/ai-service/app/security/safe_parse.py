"""Isolated parsing: untrusted files are parsed in a separate worker process with a wall-clock
timeout and (on Linux) an address-space limit. Uploaded content is never executed.

If a parse exceeds the timeout, the worker pool is torn down and recreated, so a hostile file
cannot wedge the service.
"""

import logging
import os
import sys
import threading
from collections.abc import Callable
from concurrent.futures import ProcessPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from concurrent.futures.process import BrokenProcessPool
from typing import Any, TypeVar

T = TypeVar("T")
logger = logging.getLogger("detecto.safe_parse")

MEMORY_LIMIT_BYTES = 1_500_000_000
WARMUP_TIMEOUT_S = 180.0


class ParseTimeout(Exception):
    pass


class ParseCrashed(Exception):
    pass


def _worker_init() -> None:
    if sys.platform.startswith("linux"):
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (MEMORY_LIMIT_BYTES, MEMORY_LIMIT_BYTES))
    try:
        from PIL import Image

        Image.MAX_IMAGE_PIXELS = 40_000_000
    except ImportError:  # pragma: no cover
        pass


def _warm() -> str:
    """Import heavy parsers and load the OCR model so the first real parse is not penalised."""
    import cv2  # noqa: F401
    import pypdf  # noqa: F401

    from app.modules import extractors, ocr

    engine = ocr.available_engine()
    if engine == "rapidocr":
        ocr._rapid()
    extractors._yara_rules()
    return engine or "none"


class IsolatedRunner:
    def __init__(self, workers: int | None = None, enabled: bool = True) -> None:
        default_workers = 1 if sys.platform == "win32" else 2
        self._workers = workers or max(
            1, int(os.environ.get("DETECTO_PARSE_WORKERS", str(default_workers)))
        )
        self._enabled = enabled
        self._lock = threading.Lock()
        self._pool: ProcessPoolExecutor | None = None
        self._ready = threading.Event()

    def _get_pool(self) -> ProcessPoolExecutor:
        with self._lock:
            if self._pool is None:
                self._ready.clear()
                self._pool = ProcessPoolExecutor(
                    max_workers=self._workers, initializer=_worker_init
                )
                pool = self._pool
                warm = [pool.submit(_warm) for _ in range(self._workers)]

                def mark_ready() -> None:
                    for f in warm:
                        try:
                            f.result(timeout=WARMUP_TIMEOUT_S)
                        except Exception:  # noqa: BLE001 - readiness only
                            break
                    self._ready.set()

                threading.Thread(target=mark_ready, daemon=True).start()
            return self._pool

    def warmup(self) -> None:
        if self._enabled:
            self._get_pool()

    def _reset(self) -> None:
        with self._lock:
            pool, self._pool = self._pool, None
        if pool is not None:
            # Kill stuck workers: shutdown(wait=False) alone would leave them running.
            for proc in list(getattr(pool, "_processes", {}).values()):
                try:
                    proc.kill()
                except Exception:  # noqa: BLE001, S110 - best-effort cleanup
                    pass
            pool.shutdown(wait=False, cancel_futures=True)

    def run(self, fn: Callable[..., T], *args: Any, timeout: float) -> T:
        if not self._enabled:
            return fn(*args)
        pool = self._get_pool()
        # Worker start-up (imports, OCR model load) does not count against the parse timeout.
        self._ready.wait(WARMUP_TIMEOUT_S)
        future = pool.submit(fn, *args)
        try:
            return future.result(timeout=timeout)
        except FutureTimeout as exc:
            logger.warning("isolated parse timed out; recycling worker pool")
            self._reset()
            raise ParseTimeout(f"parsing exceeded {timeout:.0f}s") from exc
        except BrokenProcessPool as exc:
            self._reset()
            raise ParseCrashed("parser process crashed (possibly memory limit)") from exc

    def shutdown(self) -> None:
        self._reset()


_runner: IsolatedRunner | None = None


def get_runner() -> IsolatedRunner:
    global _runner
    if _runner is None:
        enabled = os.environ.get("DETECTO_ISOLATE_PARSING", "true").lower() != "false"
        _runner = IsolatedRunner(enabled=enabled)
    return _runner
