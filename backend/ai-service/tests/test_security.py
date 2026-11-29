import httpx
import pytest

from app.security.redaction import luhn_ok, redact
from app.security.safe_fetch import safe_fetch
from app.security.ssrf_guard import SSRFBlocked, is_blocked_ip, validate_url


def public(_h: str, _p: int) -> list[str]:
    return ["93.184.216.34"]


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/",
        "http://localhost/admin",
        "http://10.0.0.5/",
        "http://192.168.1.1/",
        "http://172.16.0.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://2130706433/",
        "http://0x7f000001/",
        "http://0177.0.0.1/",
        "http://100.64.0.1/",
        "http://0.0.0.0/",
        "http://[fd00::1]/",
        "file:///etc/passwd",
        "gopher://example.com/",
        "http://user:pass@example.com/",
        "http://example.com:22/",
        "http://router.local/",
    ],
)
def test_ssrf_guard_blocks_internal_destinations(url: str) -> None:
    with pytest.raises(SSRFBlocked):
        validate_url(url, resolver=public)


def test_ssrf_guard_blocks_hostname_resolving_to_private_ip() -> None:
    with pytest.raises(SSRFBlocked):
        validate_url("http://evil.example/", resolver=lambda h, p: ["10.1.2.3"])
    with pytest.raises(SSRFBlocked):  # any private answer in the set blocks
        validate_url("http://evil.example/", resolver=lambda h, p: ["93.184.216.34", "127.0.0.1"])


def test_ssrf_guard_allows_public_and_pins_ip() -> None:
    t = validate_url("https://example.com/path?q=1", resolver=public)
    assert t.ip == "93.184.216.34" and t.host == "example.com" and t.path == "/path?q=1"


def test_blocked_ip_helper() -> None:
    assert is_blocked_ip("169.254.169.254")
    assert not is_blocked_ip("8.8.8.8")


def test_safe_fetch_revalidates_redirects_to_internal() -> None:
    calls: list[str] = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(str(req.url))
        return httpx.Response(302, headers={"location": "http://169.254.169.254/latest/"})

    res = safe_fetch("http://example.com/", resolver=public, transport=httpx.MockTransport(handler))
    assert res.blocked and res.status is None
    assert len(calls) == 1  # the metadata address was never contacted
    assert calls[0].startswith("http://93.184.216.34")  # connected to the validated IP


def test_safe_fetch_dns_rebinding_on_redirect_is_blocked() -> None:
    answers = iter([["93.184.216.34"], ["127.0.0.1"]])

    def handler(req: httpx.Request) -> httpx.Response:
        return httpx.Response(301, headers={"location": "http://example.com/again"})

    res = safe_fetch(
        "http://example.com/",
        resolver=lambda h, p: next(answers),
        transport=httpx.MockTransport(handler),
    )
    assert res.blocked


def test_safe_fetch_caps_size_and_redirects() -> None:
    def big(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=b"a" * 5000, headers={"content-type": "text/html"})

    res = safe_fetch(
        "http://example.com/", resolver=public, max_bytes=1000, transport=httpx.MockTransport(big)
    )
    assert res.truncated and len(res.body) == 1000

    def loop(req: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "/next"})

    res = safe_fetch(
        "http://example.com/", resolver=public, max_redirects=3, transport=httpx.MockTransport(loop)
    )
    assert res.error == "too many redirects"


def test_safe_fetch_sends_no_cookies_or_credentials() -> None:
    seen: dict[str, str] = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen.update(req.headers)
        return httpx.Response(200, content=b"ok")

    safe_fetch("http://example.com/", resolver=public, transport=httpx.MockTransport(handler))
    assert "cookie" not in seen and "authorization" not in seen
    assert seen["host"] == "example.com"


def test_redaction_masks_pii_but_keeps_evidence() -> None:
    text = (
        "Mail me at john.doe@gmail.com or call +91 98765 43210. Card 4111 1111 1111 1111, "
        "PAN ABCDE1234F, Aadhaar 2345 6789 0123, a/c no 123456789012. "
        "Pay 9876543210@ybl. Visit http://sbi-kyc.example/login"
    )
    r = redact(text)
    assert "john.doe" not in r.text and "@gmail.com" in r.text
    assert "98765 43210" not in r.text
    assert "4111 1111 1111 1111" not in r.text and "1111" in r.text
    assert "ABCDE1234F" not in r.text
    assert "2345 6789 0123" not in r.text
    assert "123456789012" not in r.text
    assert "9876543210@ybl" not in r.text and "@ybl" in r.text
    assert "http://sbi-kyc.example/login" in r.text
    assert r.counts["card"] == 1


def test_luhn() -> None:
    assert luhn_ok("4111111111111111")
    assert not luhn_ok("4111111111111112")
