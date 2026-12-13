"""Threat intelligence.

Free feeds (OpenPhish community, Phishing.Database, URLhaus) are DOWNLOADED periodically and matched LOCALLY, so a
user's URL is never sent to those services. Key-gated sources (Google Safe Browsing, VirusTotal,
AbuseIPDB) and Spamhaus DBL are only used when configured, and every use is recorded as an
external transmission. A failed lookup is a limitation, never a clean result.
"""

import base64
import hashlib
import json
import logging
import socket
import threading
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import numpy as np

from app.modules.url_features import BRANDS, RELATED_OFFICIAL, normalize_url
from app.recognition.entities import registered_domain

logger = logging.getLogger("detecto.threat_intel")


@dataclass(frozen=True)
class FeedSpec:
    name: str
    url: str
    licence: str
    headers: tuple[tuple[str, str], ...] = ()
    disabled_reason: str | None = None
    # Large community domain lists are kept as sorted 8-byte hashes: about 3 MB for 400,000 domains.
    domains_only: bool = False


def feed_specs() -> list[FeedSpec]:
    from app.core.config import get_settings

    s = get_settings()
    urlhaus_ready = bool(s.abusech_auth_key and s.urlhaus_export_url)
    return [
        FeedSpec(
            "OpenPhish Community Feed",
            "https://openphish.com/feed.txt",
            "Free community feed (non-commercial use)",
        ),
        FeedSpec(
            "Phishing.Database active domains",
            "https://raw.githubusercontent.com/Phishing-Database/Phishing.Database/master/"
            "phishing-domains-ACTIVE.txt",
            "MIT (community maintained)",
            domains_only=True,
        ),
        # Since 21 Oct 2026 abuse.ch exports need a (free) Auth-Key: optional, off by default.
        FeedSpec(
            "URLhaus (abuse.ch) recent URLs",
            s.urlhaus_export_url,
            "CC0 (abuse.ch); requires a free abuse.ch Auth-Key",
            headers=(("Auth-Key", s.abusech_auth_key),) if urlhaus_ready else (),
            disabled_reason=None
            if urlhaus_ready
            else "not configured: set DETECTO_ABUSECH_AUTH_KEY and DETECTO_URLHAUS_EXPORT_URL",
        ),
    ]


@dataclass
class Feed:
    spec: FeedSpec
    urls: set[str] = field(default_factory=set)
    hosts: set[str] = field(default_factory=set)
    domain_hashes: "np.ndarray[Any, np.dtype[np.uint64]]" = field(
        default_factory=lambda: np.empty(0, dtype=np.uint64)
    )
    fetched_at: str | None = None
    error: str | None = None


@dataclass
class IntelHit:
    source: str
    matched: str
    match_type: str  # "url" | "host"
    listed_at: str | None
    community: bool = False  # community list: strong hint, weaker than a curated feed


def _domain_hash(domain: str) -> int:
    return int.from_bytes(hashlib.blake2b(domain.encode(), digest_size=8).digest(), "big")


# Sites that host content for anyone: one bad page must not condemn the whole domain.
SHARED_HOSTS = {
    "google.com", "github.io", "github.com", "blogspot.com", "wordpress.com", "weebly.com",
    "wixsite.com", "vercel.app", "netlify.app", "pages.dev", "workers.dev", "web.app",
    "firebaseapp.com", "herokuapp.com", "bit.ly", "t.co", "tinyurl.com", "telegram.org", "t.me",
}  # fmt: skip


class FeedStore:
    def __init__(self, directory: Path) -> None:
        self.dir = directory
        self.feeds = {s.name: Feed(s, error=s.disabled_reason) for s in feed_specs()}
        self._lock = threading.Lock()

    def _path(self, spec: FeedSpec) -> Path:
        return self.dir / (spec.name.split()[0].lower() + ".txt")

    def _ingest(self, feed: Feed, text: str, fetched_at: str) -> None:
        if feed.spec.domains_only:
            names = {ln.strip().lower() for ln in text.splitlines()}
            found = np.fromiter(
                (_domain_hash(n) for n in names if n and n[0] != "#" and "." in n), dtype=np.uint64
            )
            found.sort()
            with self._lock:
                feed.domain_hashes, feed.fetched_at, feed.error = found, fetched_at, None
            return
        urls, hosts = set(), set()
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                norm = normalize_url(line)
            except ValueError:
                continue
            urls.add(norm)
            host = httpx.URL(norm).host
            if host:
                hosts.add(host)
        with self._lock:
            feed.urls, feed.hosts, feed.fetched_at, feed.error = urls, hosts, fetched_at, None

    def load_cached(self) -> None:
        for feed in self.feeds.values():
            p = self._path(feed.spec)
            meta = p.with_suffix(".json")
            if p.exists():
                fetched = json.loads(meta.read_text())["fetched_at"] if meta.exists() else None
                self._ingest(
                    feed, p.read_text(encoding="utf-8", errors="replace"), fetched or "unknown"
                )

    def refresh(self, timeout_s: float = 30.0) -> dict[str, str]:
        """Download feeds (trusted fixed URLs, not user input)."""
        self.dir.mkdir(parents=True, exist_ok=True)
        results: dict[str, str] = {}
        for feed in self.feeds.values():
            if feed.spec.disabled_reason:
                results[feed.spec.name] = f"skipped: {feed.spec.disabled_reason}"
                continue
            try:
                resp = httpx.get(
                    feed.spec.url,
                    timeout=timeout_s,
                    follow_redirects=True,
                    headers={"User-Agent": "DetectoBot/1.0 (feed sync)", **dict(feed.spec.headers)},
                )
                resp.raise_for_status()
                text = resp.text[:20_000_000]
                fetched = datetime.now(UTC).isoformat()
                self._path(feed.spec).write_text(text, encoding="utf-8")
                self._path(feed.spec).with_suffix(".json").write_text(
                    json.dumps({"fetched_at": fetched})
                )
                self._ingest(feed, text, fetched)
                results[feed.spec.name] = (
                    f"ok ({len(feed.urls) or len(feed.domain_hashes)} entries)"
                )
            except (httpx.HTTPError, OSError) as exc:
                feed.error = type(exc).__name__
                results[feed.spec.name] = f"failed: {feed.error}"
                logger.warning("feed refresh failed: %s %s", feed.spec.name, feed.error)
        return results

    def lookup(self, url: str) -> list[IntelHit]:
        norm = normalize_url(url)
        host = httpx.URL(norm).host
        hits: list[IntelHit] = []
        with self._lock:
            for feed in self.feeds.values():
                if feed.spec.domains_only:
                    if self._domain_listed(feed, host):
                        hits.append(
                            IntelHit(feed.spec.name, host, "host", feed.fetched_at, community=True)
                        )
                    continue
                if norm in feed.urls or norm.rstrip("/") in feed.urls:
                    hits.append(IntelHit(feed.spec.name, norm, "url", feed.fetched_at))
                elif host and host in feed.hosts and feed.spec.name.startswith("URLhaus"):
                    # URLhaus lists malware-distribution hosts; host-level match is meaningful
                    hits.append(IntelHit(feed.spec.name, host, "host", feed.fetched_at))
        return hits

    @staticmethod
    def _domain_listed(feed: Feed, host: str) -> bool:
        if not host or not len(feed.domain_hashes):
            return False
        if host in SHARED_HOSTS or host in RELATED_OFFICIAL:
            return False
        if any(host == d or host == f"www.{d}" for official in BRANDS.values() for d in official):
            return False
        for name in {host, host.removeprefix("www.")}:
            h = np.uint64(_domain_hash(name))
            i = int(np.searchsorted(feed.domain_hashes, h))
            if i < len(feed.domain_hashes) and feed.domain_hashes[i] == h:
                return True
        return False

    def available(self) -> list[str]:
        return [f.spec.name for f in self.feeds.values() if f.fetched_at]

    def status(self) -> list[dict[str, Any]]:
        return [
            {
                "name": f.spec.name,
                "url": f.spec.url,
                "licence": f.spec.licence,
                "entries": len(f.urls) or len(f.domain_hashes),
                "fetchedAt": f.fetched_at,
                "error": f.error,
            }
            for f in self.feeds.values()
        ]

    def search(self, query: str, limit: int = 50) -> list[dict[str, str]]:
        q = query.lower().strip()
        out: list[dict[str, str]] = []
        with self._lock:
            for f in self.feeds.values():
                for u in f.urls:
                    if q in u:
                        out.append(
                            {"url": u, "source": f.spec.name, "fetchedAt": f.fetched_at or ""}
                        )
                        if len(out) >= limit:
                            return out
        return out

    def stats(self) -> dict[str, Any]:
        tlds: dict[str, int] = {}
        with self._lock:
            for f in self.feeds.values():
                for h in f.hosts:
                    tld = h.rsplit(".", 1)[-1]
                    tlds[tld] = tlds.get(tld, 0) + 1
        top = sorted(tlds.items(), key=lambda kv: kv[1], reverse=True)[:12]
        return {"feeds": self.status(), "topTlds": [{"tld": k, "count": v} for k, v in top]}


_store: FeedStore | None = None
_store_lock = threading.Lock()


def get_feed_store(directory: Path) -> FeedStore:
    global _store
    with _store_lock:
        if _store is None:
            _store = FeedStore(directory)
            _store.load_cached()
        return _store


def _age_hours(fetched_at: str | None) -> float:
    if not fetched_at or fetched_at == "unknown":
        return float("inf")
    try:
        return (datetime.now(UTC) - datetime.fromisoformat(fetched_at)).total_seconds() / 3600
    except ValueError:
        return float("inf")


def start_feed_refresher(directory: Path, every_hours: float) -> None:
    store = get_feed_store(directory)

    def loop() -> None:
        while True:
            stale = not store.available() or any(
                _age_hours(f.fetched_at) > every_hours
                for f in store.feeds.values()
                if not f.spec.disabled_reason
            )
            if stale:
                store.refresh()
            time.sleep(600)

    threading.Thread(target=loop, name="feed-refresher", daemon=True).start()


# --- Key-gated sources -------------------------------------------------------------------


def google_safe_browsing(url: str, key: str, timeout: float = 5.0) -> list[str]:
    body = {
        "client": {"clientId": "detecto", "clientVersion": "1.0"},
        "threatInfo": {
            "threatTypes": [
                "MALWARE",
                "SOCIAL_ENGINEERING",
                "UNWANTED_SOFTWARE",
                "POTENTIALLY_HARMFUL_APPLICATION",
            ],
            "platformTypes": ["ANY_PLATFORM"],
            "threatEntryTypes": ["URL"],
            "threatEntries": [{"url": url}],
        },
    }
    resp = httpx.post(
        "https://safebrowsing.googleapis.com/v4/threatMatches:find",
        params={"key": key},
        json=body,
        timeout=timeout,
    )
    resp.raise_for_status()
    return [str(m.get("threatType")) for m in resp.json().get("matches", [])]


def virustotal_url(url: str, key: str, timeout: float = 6.0) -> dict[str, int] | None:
    url_id = base64.urlsafe_b64encode(url.encode()).decode().strip("=")
    resp = httpx.get(
        f"https://www.virustotal.com/api/v3/urls/{url_id}",
        headers={"x-apikey": key},
        timeout=timeout,
    )
    if resp.status_code == 404:
        return None
    resp.raise_for_status()
    stats = resp.json()["data"]["attributes"]["last_analysis_stats"]
    return {k: int(v) for k, v in stats.items()}


def abuseipdb(ip: str, key: str, timeout: float = 5.0) -> dict[str, Any]:
    resp = httpx.get(
        "https://api.abuseipdb.com/api/v2/check",
        params={"ipAddress": ip, "maxAgeInDays": 90},
        headers={"Key": key, "Accept": "application/json"},
        timeout=timeout,
    )
    resp.raise_for_status()
    data = resp.json()["data"]
    return {
        "abuseConfidenceScore": int(data.get("abuseConfidenceScore", 0)),
        "totalReports": int(data.get("totalReports", 0)),
    }


def spamhaus_dbl(domain: str) -> str | None:
    """Return the DBL listing code, None if not listed. Raises on resolver-blocked responses."""
    try:
        answer = socket.gethostbyname(f"{registered_domain(domain)}.dbl.spamhaus.org")
    except socket.gaierror:
        return None
    if answer.startswith("127.255.255."):
        raise RuntimeError("Spamhaus refused the query (public/open resolver)")
    return answer
