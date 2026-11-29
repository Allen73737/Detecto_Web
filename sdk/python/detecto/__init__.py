"""Detecto API client for Python.

    from detecto import Detecto
    client = Detecto(api_key="dk_live_...", base_url="http://localhost:4000")
    report = client.analyze_text("Your KYC is pending ...")        # waits for the report
    print(report["verdict"], report["riskScore"])                 # riskScore is NOT a probability
"""

from __future__ import annotations

import hashlib
import hmac
import mimetypes
import time
from pathlib import Path
from typing import Any

import httpx

__all__ = ["Detecto", "DetectoError", "verify_webhook"]
__version__ = "1.0.0"


class DetectoError(Exception):
    def __init__(self, status: int, code: str, message: str, request_id: str | None = None):
        super().__init__(f"{code}: {message}")
        self.status, self.code, self.message, self.request_id = status, code, message, request_id


class Detecto:
    def __init__(self, api_key: str, base_url: str = "http://localhost:4000", *,
                 timeout: float = 60.0, transport: httpx.BaseTransport | None = None) -> None:
        self._http = httpx.Client(base_url=base_url.rstrip("/"), timeout=timeout,
                                  headers={"X-API-Key": api_key}, transport=transport)

    def close(self) -> None:
        self._http.close()

    def __enter__(self) -> Detecto:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()

    def _req(self, method: str, path: str, **kw: Any) -> Any:
        res = self._http.request(method, path, **kw)
        if res.status_code >= 400:
            try:
                err = res.json()["error"]
            except (ValueError, KeyError):
                err = {"code": "HTTP_ERROR", "message": res.text[:200], "requestId": None}
            raise DetectoError(res.status_code, err.get("code", "HTTP_ERROR"),
                               err.get("message", ""), err.get("requestId"))
        return res.json() if res.content else None

    # -- analysis -----------------------------------------------------------------------
    def _analyze(self, kind: str, wait: bool, poll_timeout: float, **kw: Any) -> dict[str, Any]:
        res = self._req("POST", f"/api/v1/analyze/{kind}", params={"wait": "true"} if wait else None,
                        **kw)
        if not wait:
            return res  # type: ignore[no-any-return]
        if res.get("report"):
            return res["report"]  # type: ignore[no-any-return]
        return self.wait_for_report(res["scan"]["id"], poll_timeout)

    def analyze_text(self, text: str, *, wait: bool = True, poll_timeout: float = 120
                     ) -> dict[str, Any]:
        return self._analyze("text", wait, poll_timeout, json={"text": text})

    def analyze_url(self, url: str, *, wait: bool = True, poll_timeout: float = 120
                    ) -> dict[str, Any]:
        return self._analyze("url", wait, poll_timeout, json={"url": url})

    def analyze_file(self, path: str | Path, *, kind: str = "document", wait: bool = True,
                     poll_timeout: float = 180) -> dict[str, Any]:
        """kind: image | qr | email | document (the server still recognises the real type)."""
        p = Path(path)
        mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        with p.open("rb") as fh:
            return self._analyze(kind, wait, poll_timeout, files={"files": (p.name, fh, mime)})

    def get_scan(self, scan_id: str) -> dict[str, Any]:
        return self._req("GET", f"/api/v1/api/scans/{scan_id}")  # type: ignore[no-any-return]

    def get_report(self, report_id: str) -> dict[str, Any]:
        return self._req("GET", f"/api/v1/api/reports/{report_id}")  # type: ignore[no-any-return]

    def wait_for_report(self, scan_id: str, timeout: float = 120, interval: float = 1.0
                        ) -> dict[str, Any]:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            scan = self.get_scan(scan_id)
            if scan["status"] == "done":
                return self.get_report(scan["reportId"])
            if scan["status"] == "failed":
                raise DetectoError(500, "SCAN_FAILED", scan.get("error") or "scan failed")
            time.sleep(interval)
        raise DetectoError(504, "TIMEOUT", f"scan {scan_id} did not finish in {timeout}s")

    # -- other endpoints ----------------------------------------------------------------
    def history(self) -> list[dict[str, Any]]:
        return self._req("GET", "/api/v1/api/history")["items"]  # type: ignore[no-any-return]

    def domain(self, domain: str) -> dict[str, Any]:
        return self._req("GET", f"/api/v1/api/domains/{domain}")  # type: ignore[no-any-return]

    def feedback(self, report_id: str, rating: str, comment: str = "") -> None:
        self._req("POST", "/api/v1/api/feedback",
                  json={"reportId": report_id, "rating": rating, "comment": comment})

    def create_investigation(self, title: str, priority: str = "medium") -> dict[str, Any]:
        return self._req("POST", "/api/v1/investigations",  # type: ignore[no-any-return]
                         json={"title": title, "priority": priority})

    def attach_evidence(self, case_id: str, report_id: str, label: str | None = None
                        ) -> dict[str, Any]:
        return self._req("POST", f"/api/v1/investigations/{case_id}/evidence",  # type: ignore[no-any-return]
                         json={"reportId": report_id, "label": label})

    def run_assistant(self, case_id: str) -> dict[str, Any]:
        return self._req("POST", f"/api/v1/investigations/{case_id}/assistant")  # type: ignore[no-any-return]


def verify_webhook(secret: str, raw_body: bytes, signature_header: str) -> bool:
    """Verify X-Detecto-Signature ('sha256=<hex>') in constant time."""
    expected = "sha256=" + hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, signature_header or "")
