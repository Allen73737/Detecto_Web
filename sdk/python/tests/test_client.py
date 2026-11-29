import hashlib
import hmac
import json

import httpx
import pytest

from detecto import Detecto, DetectoError, verify_webhook

REPORT = {"id": "r1", "verdict": "high", "riskScore": 72, "fraudProbability": None}


def make(handler):  # type: ignore[no-untyped-def]
    return Detecto("dk_live_test", "http://api.test", transport=httpx.MockTransport(handler))


def test_analyze_text_wait_returns_report_and_sends_key() -> None:
    seen = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["key"] = req.headers["x-api-key"]
        seen["path"] = req.url.path
        seen["wait"] = req.url.params.get("wait")
        seen["body"] = json.loads(req.content)
        return httpx.Response(200, json={"scan": {"id": "s1"}, "report": REPORT})

    rep = make(handler).analyze_text("share your OTP")
    assert rep["verdict"] == "high"
    assert seen == {"key": "dk_live_test", "path": "/api/v1/analyze/text", "wait": "true",
                    "body": {"text": "share your OTP"}}


def test_falls_back_to_polling_when_wait_times_out() -> None:
    calls = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.path)
        if req.url.path.startswith("/api/v1/analyze"):
            return httpx.Response(202, json={"scan": {"id": "s1", "status": "analyzing"}})
        if req.url.path == "/api/v1/api/scans/s1":
            return httpx.Response(200, json={"id": "s1", "status": "done", "reportId": "r1"})
        return httpx.Response(200, json=REPORT)

    assert make(handler).analyze_url("http://x.test")["id"] == "r1"
    assert calls[-1] == "/api/v1/api/reports/r1"


def test_errors_use_the_standard_shape() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(429, json={"error": {"code": "RATE_LIMITED", "message": "slow down",
                                                   "requestId": "q1"}})

    with pytest.raises(DetectoError) as exc:
        make(handler).history()
    assert exc.value.status == 429 and exc.value.code == "RATE_LIMITED"


def test_verify_webhook() -> None:
    body = b'{"event":"scan.completed"}'
    sig = "sha256=" + hmac.new(b"s3cret", body, hashlib.sha256).hexdigest()
    assert verify_webhook("s3cret", body, sig)
    assert not verify_webhook("wrong", body, sig)
