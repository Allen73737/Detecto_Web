"""Identical submissions reuse an earlier report: fast, honest about the reuse, never stale-safe."""

import time
from typing import Any

import pytest

from app.core.config import Settings
from app.jobs import JobStore, ResultCache, content_key

SCAM = "Your SBI KYC expires today. Share the OTP with our executive to avoid account block."


def _wait(store: JobStore, job_id: str) -> Any:
    for _ in range(600):
        job = store.get(job_id)
        assert job is not None
        if job.stage in ("done", "failed"):
            return job
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def test_content_key_depends_only_on_content() -> None:
    a = content_key("hi", [("a.png", b"123"), ("b.pdf", b"456")], [])
    b = content_key("hi", [("other.pdf", b"456"), ("x.png", b"123")], [])
    assert a == b  # file names and order do not matter, bytes do
    assert a != content_key("hi ", [("a.png", b"123"), ("b.pdf", b"456")], [])
    assert a != content_key("hi", [("a.png", b"123")], [])
    assert a != content_key("hi", [("a.png", b"123"), ("b.pdf", b"456")], [{"value": "x.test"}])


def test_repeat_submission_is_instant_and_says_so(settings: Settings) -> None:
    store = JobStore(workers=1)
    first = _wait(store, store.submit(settings, SCAM, [], [], 24)).report
    t0 = time.perf_counter()
    job_id = store.submit(settings, SCAM, [], [], 24)
    second = store.get(job_id)
    assert second is not None and second.stage == "done"  # no pipeline run at all
    assert time.perf_counter() - t0 < 0.5
    rep = second.report
    assert rep.id != first.id
    assert rep.verdict == first.verdict and rep.risk_score == first.risk_score
    assert "result was reused" in rep.limitations[0]
    assert rep.technical.timings["cache_hit"] == 1.0
    assert "cache_hit" not in first.technical.timings  # the original is not modified
    assert store.stats()["resultCache"]["hits"] == 1


def test_ttl_zero_disables_cache(settings: Settings) -> None:
    settings.result_cache_ttl_s = 0
    store = JobStore(workers=1)
    _wait(store, store.submit(settings, SCAM, [], [], 24))
    again = _wait(store, store.submit(settings, SCAM, [], [], 24)).report
    assert not any("reused" in lim for lim in again.limitations)


def test_inconclusive_and_expired_results_are_not_reused(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    cache = ResultCache(max_entries=2)

    class R:
        verdict = "inconclusive"

    cache.put("k", R())  # type: ignore[arg-type]
    assert cache.get("k", 60) is None
    R.verdict = "high"
    cache.put("k", R())  # type: ignore[arg-type]
    assert cache.get("k", 60) is not None
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + 120)
    assert cache.get("k", 60) is None  # expired


def test_cache_is_bounded() -> None:
    cache = ResultCache(max_entries=2)

    class R:
        verdict = "low"

    for k in ("a", "b", "c"):
        cache.put(k, R())  # type: ignore[arg-type]
    assert cache.get("a", 60) is None
    assert cache.get("c", 60) is not None
