"""Entity extraction (URLs, domains, emails, phones, UPI IDs, IPs, crypto wallets).

Runs on the ORIGINAL text so evidence is not lost; values are redacted before storage via
app.security.redaction.redact_value.
"""

import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

URL_RE = re.compile(
    r"(?i)\b((?:https?://|hxxps?://|www\.)[^\s<>\"'`()\[\]{}]+|"
    r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24})/[^\s<>\"'`()\[\]{}]*|"
    r"(?:bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rb\.gy|shorturl\.at|t\.ly|ow\.ly|"
    r"tiny\.cc|s\.id|v\.gd|wa\.me|t\.me)/[A-Za-z0-9_+-]+)"
)
UPI_LINK_RE = re.compile(r"(?i)\bupi://pay\?[^\s<>\"'`()\[\]{}]+")
BARE_DOMAIN_RE = re.compile(
    r"(?i)(?<![@\w.-])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|net|org|in|co|info|"
    r"xyz|top|online|site|club|live|shop|app|io|me|ru|cn|tk|ml|ga|cf|gq|link|click|support|"
    r"help|vip|buzz|icu|work|gov|edu|biz|us|uk|co\.in|org\.in|net\.in))(?![\w-])"
)
EMAIL_RE = re.compile(r"(?i)\b[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24}\b")
UPI_RE = re.compile(
    r"(?i)\b[a-z0-9._-]{2,256}@(?:ok(?:axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|upi|apl|"
    r"yapl|ptyes|ptsbi|pthdfc|ptaxis|axisbank|hdfcbank|icici|sbi|kotak|indus|federal|idfcbank|"
    r"freecharge|airtel|jio|postbank|aubank|rbl|yesbank|barodampay|unionbank|cnrb|pnb|"
    r"[a-z]{2,15})\b(?!\.[a-z])"
)
PHONE_RE = re.compile(
    r"(?<![\w/.])(?:\+?91[ -]?|0)?[6-9]\d{4}[ -]?\d{5}(?![\w/])|"
    r"(?<![\w/.])\+\d{1,3}[ -]?\d{2,4}[ -]?\d{3,4}[ -]?\d{3,4}(?![\w/])"
)
IP_RE = re.compile(r"\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b")
BTC_RE = re.compile(r"\b(?:bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b")
ETH_RE = re.compile(r"\b0x[a-fA-F0-9]{40}\b")


@dataclass
class Extracted:
    type: str
    value: str
    start: int
    end: int


@lru_cache(maxsize=1)
def _tld() -> Any:
    import tldextract

    # Offline: use the bundled public-suffix snapshot; never fetch at runtime.
    return tldextract.TLDExtract(suffix_list_urls=(), cache_dir=None)


def registered_domain(host: str) -> str:
    ext = _tld()(host)
    rd = (
        ext.top_domain_under_public_suffix
        if hasattr(ext, "top_domain_under_public_suffix")
        else ext.registered_domain
    )
    return str(rd or host).lower()


def split_host(host: str) -> tuple[str, str, str]:
    ext = _tld()(host)
    return ext.subdomain.lower(), ext.domain.lower(), ext.suffix.lower()


def _clean_url(raw: str) -> str:
    url = raw.rstrip(".,;:!?)]}'\"")
    url = re.sub(r"(?i)^hxxp", "http", url)
    if not re.match(r"(?i)^https?://", url):
        url = "http://" + url
    return url


def extract_entities(text: str) -> list[Extracted]:
    out: list[Extracted] = []
    url_spans: list[tuple[int, int]] = []
    for m in URL_RE.finditer(text):
        out.append(Extracted("url", _clean_url(m.group(0)), m.start(), m.end()))
        url_spans.append((m.start(), m.end()))

    def inside_url(pos: int) -> bool:
        return any(s <= pos < e for s, e in url_spans)

    email_spans: list[tuple[int, int]] = []
    for m in EMAIL_RE.finditer(text):
        if not inside_url(m.start()):
            out.append(Extracted("email", m.group(0), m.start(), m.end()))
            email_spans.append((m.start(), m.end()))
    for m in UPI_LINK_RE.finditer(text):
        pa = re.search(r"(?i)(?:^|[?&])pa=([^&\s]+)", m.group(0))
        if pa:
            out.append(Extracted("upi", pa.group(1), m.start(), m.end()))
    for m in UPI_RE.finditer(text):
        if not inside_url(m.start()) and not any(s <= m.start() < e for s, e in email_spans):
            out.append(Extracted("upi", m.group(0), m.start(), m.end()))
    for m in BARE_DOMAIN_RE.finditer(text):
        if not inside_url(m.start()) and not any(s <= m.start() < e for s, e in email_spans):
            out.append(Extracted("url", _clean_url(m.group(0)), m.start(), m.end()))
            url_spans.append((m.start(), m.end()))
    for m in PHONE_RE.finditer(text):
        if not inside_url(m.start()):
            out.append(Extracted("phone", re.sub(r"[ -]", "", m.group(0)), m.start(), m.end()))
    for m in IP_RE.finditer(text):
        if not inside_url(m.start()):
            out.append(Extracted("ip", m.group(0), m.start(), m.end()))
    for rx in (BTC_RE, ETH_RE):
        for m in rx.finditer(text):
            if not inside_url(m.start()):
                out.append(Extracted("crypto_wallet", m.group(0), m.start(), m.end()))
    return out


def extract_urls(text: str) -> list[str]:
    seen: list[str] = []
    for e in extract_entities(text):
        if e.type == "url" and e.value not in seen:
            seen.append(e.value)
    return seen
