"""Outbound HTTP with SSRF protection.

- Every hop (including each redirect) is validated by the SSRF guard.
- We connect to the validated IP (Host header + SNI set to the hostname), so DNS rebinding
  between validation and connection cannot redirect us to an internal address.
- Redirect count, response size and time are capped. No cookies, no credentials, no JS.
"""

import socket
import ssl
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urljoin

import httpx

from app.security.ssrf_guard import Resolver, SSRFBlocked, ValidatedTarget, validate_url

USER_AGENT = "DetectoBot/1.0 (+scam analysis; no JS; contact via project repo)"


@dataclass
class FetchResult:
    requested_url: str
    final_url: str
    status: int | None
    content_type: str
    body: bytes
    truncated: bool
    redirect_chain: list[str] = field(default_factory=list)
    error: str | None = None
    blocked: bool = False
    elapsed_ms: float = 0.0


def _ip_url(target: ValidatedTarget) -> str:
    host = f"[{target.ip}]" if ":" in target.ip else target.ip
    return f"{target.scheme}://{host}:{target.port}{target.path}"


def safe_fetch(
    url: str,
    *,
    timeout_s: float = 5.0,
    max_bytes: int = 1_000_000,
    max_redirects: int = 5,
    method: str = "GET",
    resolver: Resolver | None = None,
    transport: httpx.BaseTransport | None = None,
) -> FetchResult:
    started = time.monotonic()
    chain: list[str] = []
    current = url
    deadline = started + timeout_s

    for _hop in range(max_redirects + 1):
        try:
            target = validate_url(current, resolver)
        except SSRFBlocked as exc:
            return FetchResult(
                url,
                current,
                None,
                "",
                b"",
                False,
                chain,
                str(exc),
                True,
                (time.monotonic() - started) * 1000,
            )
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return FetchResult(
                url,
                current,
                None,
                "",
                b"",
                False,
                chain,
                "timeout",
                False,
                (time.monotonic() - started) * 1000,
            )
        headers = {
            "Host": target.host if target.port in (80, 443) else f"{target.host}:{target.port}",
            "User-Agent": USER_AGENT,
            "Accept": "text/html,*/*;q=0.5",
        }
        try:
            with httpx.Client(
                timeout=remaining, follow_redirects=False, transport=transport, trust_env=False
            ) as client:
                req = client.build_request(
                    method,
                    _ip_url(target),
                    headers=headers,
                    extensions={"sni_hostname": target.host},
                )
                resp = client.send(req, stream=True)
                try:
                    if resp.is_redirect and "location" in resp.headers:
                        chain.append(current)
                        current = urljoin(current, resp.headers["location"])
                        continue
                    body = bytearray()
                    truncated = False
                    for chunk in resp.iter_bytes():
                        body.extend(chunk)
                        if len(body) > max_bytes:
                            truncated = True
                            del body[max_bytes:]
                            break
                        if time.monotonic() > deadline:
                            truncated = True
                            break
                    return FetchResult(
                        url,
                        current,
                        resp.status_code,
                        resp.headers.get("content-type", ""),
                        bytes(body),
                        truncated,
                        chain,
                        None,
                        False,
                        (time.monotonic() - started) * 1000,
                    )
                finally:
                    resp.close()
        except httpx.HTTPError as exc:
            return FetchResult(
                url,
                current,
                None,
                "",
                b"",
                False,
                chain,
                type(exc).__name__,
                False,
                (time.monotonic() - started) * 1000,
            )

    return FetchResult(
        url,
        current,
        None,
        "",
        b"",
        False,
        chain,
        "too many redirects",
        False,
        (time.monotonic() - started) * 1000,
    )


@dataclass
class TlsInfo:
    ok: bool
    version: str | None = None
    issuer: str | None = None
    subject: str | None = None
    not_before: str | None = None
    not_after: str | None = None
    cert_age_days: float | None = None
    error: str | None = None


def tls_probe(host: str, timeout_s: float = 4.0, resolver: Resolver | None = None) -> TlsInfo:
    """Handshake with certificate verification against the hostname (connects to validated IP)."""
    try:
        target = validate_url(f"https://{host}/", resolver)
    except SSRFBlocked as exc:
        return TlsInfo(ok=False, error=f"blocked: {exc}")
    ctx = ssl.create_default_context()
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    try:
        with socket.create_connection((target.ip, 443), timeout=timeout_s) as raw:
            with ctx.wrap_socket(raw, server_hostname=host) as tls:
                cert = tls.getpeercert() or {}
                version = tls.version()
    except ssl.SSLCertVerificationError as exc:
        return TlsInfo(ok=False, error=f"certificate verification failed: {exc.verify_message}")
    except (OSError, ssl.SSLError) as exc:
        return TlsInfo(ok=False, error=type(exc).__name__)

    def _name(field_name: str) -> str | None:
        parts: Any = cert.get(field_name) or ()
        for rdn in parts:
            for key, value in rdn:
                if key in ("organizationName", "commonName"):
                    return str(value)
        return None

    not_before = str(cert.get("notBefore", "")) or None
    age = None
    if not_before:
        try:
            nb = datetime.fromtimestamp(ssl.cert_time_to_seconds(not_before), UTC)
            age = (datetime.now(UTC) - nb).total_seconds() / 86400
        except ValueError:
            age = None
    return TlsInfo(
        ok=True,
        version=version,
        issuer=_name("issuer"),
        subject=_name("subject"),
        not_before=not_before,
        not_after=str(cert.get("notAfter", "")) or None,
        cert_age_days=age,
    )
