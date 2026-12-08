"""Domain intelligence: DNS, RDAP registration data, TLS, hosting network.

Domain age is a WEAK, context-dependent signal and is never treated as proof of fraud.
Results are cached (TTL) to respect upstream rate limits.
"""

import socket
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field
from datetime import UTC, datetime
from typing import Any

import dns.exception
import dns.resolver
import httpx

from app.recognition.entities import registered_domain
from app.security.safe_fetch import tls_probe
from app.security.ssrf_guard import SSRFBlocked, is_blocked_ip


@dataclass
class DomainIntel:
    domain: str
    registered_domain: str
    resolves: bool | None = None
    a_records: list[str] = field(default_factory=list)
    mx_records: list[str] = field(default_factory=list)
    has_spf: bool | None = None
    has_dmarc: bool | None = None
    registration_date: str | None = None
    age_days: float | None = None
    registrar: str | None = None
    rdap_source: str | None = None
    hosting_network: str | None = None
    hosting_country: str | None = None
    tls: dict[str, Any] | None = None
    errors: list[str] = field(default_factory=list)
    checked_at: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


_cache: dict[str, tuple[float, DomainIntel]] = {}
_lock = threading.Lock()
CACHE_TTL_S = 6 * 3600
_default_dns_down_until = 0.0
_DNS_COOLDOWN_S = 600.0
_PUBLIC_NS = ["1.1.1.1", "8.8.8.8"]


def _resolver(timeout: float, *, public: bool = False) -> dns.resolver.Resolver:
    r = dns.resolver.Resolver(configure=not public)
    if public:
        r.nameservers = list(_PUBLIC_NS)
    r.lifetime = timeout
    r.timeout = timeout
    return r


def _txt(r: dns.resolver.Resolver, name: str) -> list[str] | None:
    """TXT records; [] if the name definitively has none, None if the lookup failed."""
    try:
        return [
            b"".join(getattr(rr, "strings", [])).decode("utf-8", "replace")
            for rr in r.resolve(name, "TXT")
        ]
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return []
    except (dns.exception.DNSException, UnicodeError):
        return None


def _system_a_records(domain: str) -> list[str] | None:
    """Fallback to the OS resolver when dnspython cannot reach the configured nameservers."""
    try:
        infos = socket.getaddrinfo(domain, 443, family=socket.AF_INET, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        return [] if exc.errno in (socket.EAI_NONAME, getattr(socket, "EAI_NODATA", -5)) else None
    return sorted({str(i[4][0]) for i in infos})


def rdap_domain(domain: str, timeout: float) -> dict[str, Any]:
    resp = httpx.get(
        f"https://rdap.org/domain/{domain}",
        timeout=timeout,
        follow_redirects=True,
        headers={"Accept": "application/rdap+json"},
    )
    if resp.status_code == 404:
        return {}
    resp.raise_for_status()
    data = resp.json()
    out: dict[str, Any] = {"source": str(resp.url.host)}
    for ev in data.get("events", []):
        if ev.get("eventAction") == "registration":
            out["registration"] = ev.get("eventDate")
    for ent in data.get("entities", []):
        if "registrar" in ent.get("roles", []):
            vcard = ent.get("vcardArray", [None, []])[1]
            for item in vcard:
                if item and item[0] == "fn":
                    out["registrar"] = item[3]
    return out


def rdap_ip(ip: str, timeout: float) -> dict[str, Any]:
    resp = httpx.get(f"https://rdap.org/ip/{ip}", timeout=timeout, follow_redirects=True)
    resp.raise_for_status()
    data = resp.json()
    return {"name": data.get("name"), "country": data.get("country")}


def domain_intel(
    domain: str, *, timeout: float = 4.0, use_cache: bool = True, with_tls: bool = True
) -> DomainIntel:
    global _default_dns_down_until
    reg = registered_domain(domain)
    key = f"{domain}|{with_tls}"
    with _lock:
        hit = _cache.get(key)
        if use_cache and hit and time.time() - hit[0] < CACHE_TTL_S:
            return hit[1]
    info = DomainIntel(
        domain=domain, registered_domain=reg, checked_at=datetime.now(UTC).isoformat()
    )
    use_public = time.monotonic() < _default_dns_down_until
    r = _resolver(min(timeout, 1.5), public=use_public)
    dns_ok = True
    try:
        info.a_records = sorted({rr.to_text() for rr in r.resolve(domain, "A")})
        info.resolves = True
    except dns.resolver.NXDOMAIN:
        info.resolves = False
    except dns.exception.DNSException:
        if not use_public:
            # Local nameserver unreachable/slow: remember briefly and fall back to public DNS
            # so MX/SPF/DMARC checks still succeed without repeating a multi-second timeout.
            _default_dns_down_until = time.monotonic() + _DNS_COOLDOWN_S
            r = _resolver(min(timeout, 1.5), public=True)
            try:
                info.a_records = sorted({rr.to_text() for rr in r.resolve(domain, "A")})
                info.resolves = True
            except dns.resolver.NXDOMAIN:
                info.resolves = False
            except dns.exception.DNSException:
                dns_ok = False
        else:
            dns_ok = False
        if not dns_ok:
            system = _system_a_records(domain)
            if system is None:
                info.errors.append("DNS lookup failed")
            else:
                info.a_records, info.resolves = system, bool(system)

    def mail_records() -> None:
        try:
            info.mx_records = sorted({rr.to_text() for rr in r.resolve(reg, "MX")})[:5]
        except dns.exception.DNSException:
            info.mx_records = []
        spf, dmarc = _txt(r, reg), _txt(r, f"_dmarc.{reg}")
        # None = unknown (lookup failed); missing SPF/DMARC is context, not a failure.
        info.has_spf = None if spf is None else any(t.lower().startswith("v=spf1") for t in spf)
        info.has_dmarc = (
            None if dmarc is None else any(t.lower().startswith("v=dmarc1") for t in dmarc)
        )

    def registration() -> None:
        try:
            rd = rdap_domain(reg, timeout)
            if rd.get("registration"):
                info.registration_date = rd["registration"]
                reg_dt = datetime.fromisoformat(str(rd["registration"]).replace("Z", "+00:00"))
                info.age_days = round((datetime.now(UTC) - reg_dt).total_seconds() / 86400, 1)
            info.registrar = rd.get("registrar")
            info.rdap_source = rd.get("source")
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            info.errors.append(f"RDAP lookup failed ({type(exc).__name__})")

    public_ips = [ip for ip in info.a_records if not is_blocked_ip(ip)]

    def hosting() -> None:
        try:
            net = rdap_ip(public_ips[0], timeout)
            info.hosting_network, info.hosting_country = net.get("name"), net.get("country")
        except (httpx.HTTPError, ValueError, KeyError) as exc:
            info.errors.append(f"IP RDAP lookup failed ({type(exc).__name__})")

    def tls() -> None:
        try:
            info.tls = asdict(tls_probe(domain, timeout))
        except SSRFBlocked as exc:
            info.tls = {"ok": False, "error": str(exc)}

    # The remaining lookups are independent network waits: run them together.
    tasks = [registration]
    if dns_ok:
        tasks.append(mail_records)
    else:
        info.errors.append("MX/SPF/DMARC records not checked (DNS resolver unreachable)")
    if public_ips:
        tasks.append(hosting)
    if with_tls and info.resolves:
        tasks.append(tls)
    with ThreadPoolExecutor(max_workers=len(tasks), thread_name_prefix="intel") as pool:
        for fut in [pool.submit(t) for t in tasks]:
            fut.result()
    with _lock:
        _cache[key] = (time.time(), info)
    return info
