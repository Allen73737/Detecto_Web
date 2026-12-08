"""Lexical URL features and lookalike / homoglyph detection (no network)."""

import math
import re
import unicodedata
from dataclasses import dataclass, field
from urllib.parse import unquote, urlsplit, urlunsplit

from app.recognition.entities import registered_domain, split_host

SHORTENERS = {
    "bit.ly",
    "tinyurl.com",
    "t.co",
    "goo.gl",
    "is.gd",
    "cutt.ly",
    "rb.gy",
    "shorturl.at",
    "t.ly",
    "ow.ly",
    "tiny.cc",
    "s.id",
    "v.gd",
    "buff.ly",
    "rebrand.ly",
    "bl.ink",
    "short.io",
    "tinu.be",
    "lnkd.in",
    "shorte.st",
    "adf.ly",
    "qr.ae",
    "surl.li",
    "u.to",
}
SUSPICIOUS_TLDS = {
    "xyz",
    "top",
    "tk",
    "ml",
    "ga",
    "cf",
    "gq",
    "buzz",
    "icu",
    "work",
    "click",
    "link",
    "live",
    "rest",
    "zip",
    "mov",
    "country",
    "kim",
    "loan",
    "support",
    "cfd",
    "sbs",
    "bond",
    "vip",
    "quest",
    "store",
    "cc",
    "pw",
    "ws",
    "uno",
    "monster",
    "bar",
}
SUSPICIOUS_TOKENS = [
    "login",
    "signin",
    "verify",
    "verification",
    "secure",
    "account",
    "update",
    "kyc",
    "banking",
    "wallet",
    "confirm",
    "password",
    "otp",
    "reward",
    "bonus",
    "free",
    "gift",
    "claim",
    "refund",
    "unlock",
    "suspend",
    "webscr",
    "invoice",
    "aadhaar",
    "challan",
    "fastag",
    "airdrop",
    "seed",
    "reactivate",
    "helpdesk",
]
DANGEROUS_URL_EXTS = (".apk", ".exe", ".msi", ".scr", ".bat", ".ps1", ".vbs", ".hta", ".iso")
# Brand -> official registered domains (used for lookalike checks; extend as needed)
BRANDS: dict[str, set[str]] = {
    "paypal": {"paypal.com"},
    "amazon": {"amazon.com", "amazon.in"},
    "flipkart": {"flipkart.com"},
    "paytm": {"paytm.com"},
    "phonepe": {"phonepe.com"},
    "google": {"google.com"},
    "googlepay": {"google.com"},
    "microsoft": {"microsoft.com", "live.com", "office.com"},
    "apple": {"apple.com", "icloud.com"},
    "netflix": {"netflix.com"},
    "facebook": {"facebook.com"},
    "instagram": {"instagram.com"},
    "whatsapp": {"whatsapp.com"},
    "telegram": {"telegram.org", "t.me"},
    "discord": {"discord.com"},
    "sbi": {"sbi.co.in", "onlinesbi.sbi", "sbi.bank.in"},
    "hdfc": {"hdfcbank.com"},
    "icici": {"icicibank.com"},
    "axis": {"axisbank.com"},
    "kotak": {"kotak.com"},
    "pnb": {"pnbindia.in"},
    "canarabank": {"canarabank.com"},
    "bankofbaroda": {"bankofbaroda.in"},
    "idfc": {"idfcfirstbank.com"},
    "yesbank": {"yesbank.in"},
    "zerodha": {"zerodha.com"},
    "groww": {"groww.in"},
    "irctc": {"irctc.co.in"},
    "incometax": {"incometax.gov.in"},
    "epfo": {"epfindia.gov.in"},
    "uidai": {"uidai.gov.in"},
    "parivahan": {"parivahan.gov.in"},
    "indiapost": {"indiapost.gov.in"},
    "bluedart": {"bluedart.com"},
    "delhivery": {"delhivery.com"},
    "fedex": {"fedex.com"},
    "dhl": {"dhl.com"},
    "linkedin": {"linkedin.com"},
    "naukri": {"naukri.com"},
    "binance": {"binance.com"},
    "coinbase": {"coinbase.com"},
    "metamask": {"metamask.io"},
    "airtel": {"airtel.in"},
    "jio": {"jio.com"},
    "npci": {"npci.org.in"},
}
CONFUSABLES = str.maketrans(
    {
        "0": "o",
        "1": "l",
        "3": "e",
        "4": "a",
        "5": "s",
        "7": "t",
        "8": "b",
        "@": "a",
        "$": "s",
        "|": "l",
    }
)


@dataclass
class UrlFeatures:
    url: str
    normalized: str
    host: str
    registered_domain: str
    length: int
    host_entropy: float
    is_ip_host: bool
    is_punycode: bool
    has_non_ascii: bool
    is_shortener: bool
    suspicious_tld: bool
    subdomain_depth: int
    has_at_symbol: bool
    suspicious_tokens: list[str] = field(default_factory=list)
    lookalike_brand: str | None = None
    lookalike_reason: str | None = None
    path_brand: str | None = None
    dangerous_ext: str | None = None
    excessive_encoding: bool = False
    scheme: str = "http"


def normalize_url(url: str) -> str:
    parts = urlsplit(url.strip())
    host = (parts.hostname or "").rstrip(".").lower()
    try:
        host = host.encode("idna").decode("ascii") if host and not host.isascii() else host
    except UnicodeError:
        pass
    netloc = host + (f":{parts.port}" if parts.port and parts.port not in (80, 443) else "")
    path = parts.path or "/"
    return urlunsplit((parts.scheme.lower() or "http", netloc, path, parts.query, ""))


def entropy(s: str) -> float:
    if not s:
        return 0.0
    counts = {c: s.count(c) for c in set(s)}
    return -sum(n / len(s) * math.log2(n / len(s)) for n in counts.values())


def levenshtein(a: str, b: str) -> int:
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def _skeleton(label: str) -> str:
    decoded = label
    if label.startswith("xn--"):
        try:
            decoded = label.encode("ascii").decode("idna")
        except UnicodeError:
            decoded = label
    folded = unicodedata.normalize("NFKD", decoded)
    folded = "".join(c for c in folded if not unicodedata.combining(c))
    # Common Cyrillic/Greek homoglyphs
    folded = folded.translate(str.maketrans("аеорсухкмтіјԁɡɩονᴠ", "aeopcyxkmtijdgiovv"))
    return folded.lower().translate(CONFUSABLES).replace("-", "")


# Legitimate domains that contain brand names but belong to the brand owner.
RELATED_OFFICIAL = {
    "amazonaws.com",
    "amazonpay.in",
    "googleusercontent.com",
    "googleapis.com",
    "gstatic.com",
    "microsoftonline.com",
    "office365.com",
    "fbcdn.net",
    "whatsapp.net",
    "paypal-objects.com",
    "netflix.net",
    "linkedin.cn",
}


def lookalike(host: str) -> tuple[str | None, str | None]:
    reg = registered_domain(host)
    if reg in RELATED_OFFICIAL or any(reg in official for official in BRANDS.values()):
        return None, None
    sub, domain, _suffix = split_host(host)
    skel = _skeleton(domain)
    parts = [_skeleton(p) for p in re.split(r"[-_]", domain) if p]
    sub_labels = [_skeleton(s) for s in re.split(r"[.\-_]", sub) if s]
    for brand in BRANDS:
        if skel == brand:
            return (
                brand,
                f"'{domain}' is visually identical to '{brand}' (homoglyph/character swap)",
            )
        if len(parts) > 1 and brand in parts:
            return brand, f"domain '{domain}' combines the brand name '{brand}' with other words"
        if (
            len(brand) >= 5
            and len(skel) >= 5
            and levenshtein(skel, brand) <= (1 if len(brand) < 7 else 2)
        ):
            return brand, f"'{domain}' is a near-miss spelling of '{brand}'"
        if brand in sub_labels:
            return brand, f"brand '{brand}' appears in the subdomain of unrelated domain '{reg}'"
    return None, None


def url_features(url: str) -> UrlFeatures:
    norm = normalize_url(url)
    parts = urlsplit(norm)
    host = parts.hostname or ""
    raw_host = urlsplit(url).hostname or ""
    is_ip = bool(re.fullmatch(r"[\d.]+|\[?[0-9a-f:]+\]?", host)) and any(c.isdigit() for c in host)
    reg = host if is_ip else registered_domain(host)
    sub = "" if is_ip else split_host(host)[0]
    lowered = unquote(norm).lower()
    tokens = [t for t in SUSPICIOUS_TOKENS if t in lowered]
    brand, reason = (None, None) if is_ip else lookalike(host)
    is_official = reg in RELATED_OFFICIAL or any(reg in official for official in BRANDS.values())
    path_and_query = f"{parts.path} {parts.query}".lower()
    path_brand = None
    if not is_official and not brand:
        for b in BRANDS:
            if len(b) >= 3 and re.search(rf"(?<![a-z0-9]){b}(?![a-z0-9])", path_and_query):
                path_brand = b
                break
    path_low = parts.path.lower()
    dangerous_ext = next((ext for ext in DANGEROUS_URL_EXTS if path_low.endswith(ext)), None)
    excessive_encoding = norm.count("%") >= 6 or len(norm) > 160
    return UrlFeatures(
        url=url,
        normalized=norm,
        host=host,
        registered_domain=reg,
        length=len(norm),
        host_entropy=round(entropy(host.replace(".", "")), 3),
        is_ip_host=is_ip,
        is_punycode="xn--" in host,
        has_non_ascii=not raw_host.isascii(),
        is_shortener=reg in SHORTENERS or host in SHORTENERS,
        suspicious_tld=host.rsplit(".", 1)[-1] in SUSPICIOUS_TLDS,
        subdomain_depth=len([s for s in sub.split(".") if s]),
        has_at_symbol="@" in parts.netloc,
        suspicious_tokens=tokens,
        lookalike_brand=brand,
        lookalike_reason=reason,
        path_brand=path_brand,
        dangerous_ext=dangerous_ext,
        excessive_encoding=excessive_encoding,
        scheme=parts.scheme,
    )
