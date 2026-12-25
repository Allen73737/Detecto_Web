import json
import time

from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.main import app
from app.schemas.report import Report

client = TestClient(app, raise_server_exceptions=False)


def wait_job(job_id: str, timeout: float = 240) -> dict:  # type: ignore[type-arg]
    deadline = time.time() + timeout
    while time.time() < deadline:
        res = client.get(f"/v1/jobs/{job_id}")
        body = res.json()
        if body["status"] in ("done", "failed"):
            return body  # type: ignore[no-any-return]
        time.sleep(0.1)
    raise AssertionError("job timed out")


def test_job_lifecycle_and_report_contract() -> None:
    res = client.post(
        "/v1/jobs",
        data={
            "payload": json.dumps(
                {
                    "text": "URGENT: your account will be blocked. Share OTP now at http://x-login.example"
                }
            )
        },
    )
    assert res.status_code == 202
    body = wait_job(res.json()["jobId"])
    assert body["status"] == "done"
    report = Report.model_validate(body["report"])  # contract round-trip
    assert report.fraud_probability is None or 0 <= report.fraud_probability <= 1
    assert "riskScore" in body["report"] and "modelConfidence" in body["report"]
    assert client.delete(f"/v1/jobs/{body['jobId']}").status_code == 204
    assert client.get(f"/v1/jobs/{body['jobId']}").status_code == 404


def test_job_with_file_upload() -> None:
    res = client.post(
        "/v1/jobs",
        data={"payload": "{}"},
        files=[
            (
                "files",
                (
                    "note.txt",
                    b"Congratulations you have won a lottery! " b"Pay the processing fee",
                    "text/plain",
                ),
            )
        ],
    )
    body = wait_job(res.json()["jobId"])
    assert body["report"]["inputs"][0]["kind"] == "file"
    assert body["report"]["verdict"] != "inconclusive"


def test_rejects_empty_and_invalid() -> None:
    assert client.post("/v1/jobs", data={"payload": "{}"}).status_code == 422
    res = client.post("/v1/jobs", data={"payload": "not json"})
    assert res.status_code == 422 and res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_internal_token_enforced(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    monkeypatch.setattr(get_settings(), "internal_token", "secret-token")
    try:
        assert client.get("/v1/fusion/config").status_code == 401
        ok = client.get("/v1/fusion/config", headers={"X-Internal-Token": "secret-token"})
        assert ok.status_code == 200
    finally:
        monkeypatch.setattr(get_settings(), "internal_token", "")


def test_intel_endpoints() -> None:
    res = client.post(
        "/v1/graph",
        json={
            "entries": [
                {"id": "a", "text": "pay to fraud.x@ybl"},
                {"id": "b", "text": "send to fraud.x@ybl"},
                {"id": "c", "text": "unrelated message"},
            ]
        },
    )
    g = res.json()
    assert g["stats"]["clusters"] == 1 and sorted(g["clusters"][0]["entries"]) == ["a", "b"]
    sim = client.post(
        "/v1/similar",
        json={
            "text": "you have won a prize claim now",
            "entries": [{"id": "x", "text": "You have WON a prize! " "Claim now"}],
        },
    ).json()
    assert sim["matches"][0]["id"] == "x"
    inv = client.post("/v1/investigate", json={"case": {"id": "c1"}, "evidence": []}).json()
    assert {"verifiedFacts", "inferences", "unresolved", "toolCalls"} <= set(inv)
