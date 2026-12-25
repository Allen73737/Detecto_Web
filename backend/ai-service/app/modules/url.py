"""URL analysis: lexical features, lookalikes, safe expansion, page checks, domain intel,
threat intelligence. All fetching goes through the SSRF guard."""

import re
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import asdict
from typing import Any

import httpx

from app.core.context import AnalysisContext, Signal
from app.modules import favicon as fav
from app.modules import threat_intel as ti
from app.modules.domain import DomainIntel, domain_intel
from app.modules.extractors import html_to_text
from app.modules.feature_models import load_feature_models
from app.modules.rules import RULESET_VERSION, run_rules
from app.modules.url_features import BRANDS, RELATED_OFFICIAL, UrlFeatures, url_features
from app.recognition.entities import registered_domain
from app.security.safe_fetch import safe_fetch
from app.security.ssrf_guard import SSRFBlocked, validate_url

LEX_SOURCE = "Detecto URL lexical analysis"
# Shared pool for background domain lookups (separate from the per-message URL pool, so a
# URL worker waiting on a lookup can never starve the pool it is waiting on).
_NET = ThreadPoolExecutor(max_workers=8, thread_name_prefix="net")
MAX_URLS = 10


def _sig(
    ctx: AnalysisContext,
    input_id: str,
    modality: str,
    group: str,
    title: str,
    reason: str,
    strength: float,
    severity: str = "medium",
    kind: str = "rule_match",
    source: str = LEX_SOURCE,
    categories: dict[str, float] | None = None,
    floor: float | None = None,
    external: str | None = None,
    confidence: float = 0.85,
) -> None:
    ctx.add_signal(
        Signal(
            module="url",
            kind=kind,
            group=group,
            title=title,
            reason=reason,
            source=source,
            strength=strength,
            confidence=confidence,
            severity=severity,
            modality=modality,
            input_id=input_id,
            categories=categories or {},
            floor=floor,
            external=external,
        )
    )


def lexical_signals(ctx: AnalysisContext, f: UrlFeatures, input_id: str, modality: str) -> None:
    u = f.normalized[:120]
    if f.lookalike_brand:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.lookalike:{f.host}",
            "Lookalike of a known brand",
            f"{f.lookalike_reason}. Official domains for '{f.lookalike_brand}': "
            f"{', '.join(sorted(BRANDS[f.lookalike_brand]))}. URL: {u}",
            0.5,
            "high",
            categories={"other.fake_website": 1.0, "other.impersonation": 0.5},
        )
    if f.path_brand:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.brand_path:{f.host}:{f.path_brand}",
            f"Brand name '{f.path_brand}' in non-official URL path",
            f"URL path references '{f.path_brand}' on unrelated domain '{f.registered_domain}'. "
            f"Official domains: {', '.join(sorted(BRANDS[f.path_brand]))}.",
            0.32,
            "medium",
            categories={"other.fake_website": 0.9, "other.impersonation": 0.5},
        )
    if f.dangerous_ext:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.exec:{f.host}:{f.dangerous_ext}",
            f"Link points directly to an installer/executable ({f.dangerous_ext})",
            f"URL ends with '{f.dangerous_ext}', commonly used to deliver malicious apps or "
            "payloads.",
            0.5,
            "high",
            categories={"other.malware": 1.0},
        )
    if f.is_ip_host:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.ip:{f.host}",
            "Link uses a raw IP address",
            f"Legitimate services rarely link to bare IP addresses: {u}",
            0.3,
            categories={"other.fake_website": 0.6},
        )
    if f.is_punycode or f.has_non_ascii:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.idn:{f.host}",
            "Internationalised (punycode) domain",
            f"Host '{f.host}' uses non-ASCII characters, which can imitate familiar names.",
            0.25,
            categories={"other.fake_website": 0.6},
        )
    if f.has_at_symbol:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.at:{f.host}",
            "'@' trick in URL",
            "Everything before '@' in a URL is ignored by browsers; used to disguise the real "
            "destination.",
            0.3,
            categories={"other.fake_website": 0.5},
        )
    if f.is_shortener:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.short:{f.host}",
            "Shortened link hides destination",
            f"'{f.host}' is a URL shortener; the real destination is not visible.",
            0.12,
            "low",
        )
    if f.suspicious_tld:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.tld:{f.host}",
            "TLD frequently abused",
            f"The '.{f.host.rsplit('.', 1)[-1]}' TLD is disproportionately used in abuse "
            "reports. Context-dependent; many legitimate sites use it.",
            0.1,
            "low",
        )
    if f.suspicious_tokens:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.tokens:{f.host}",
            "Sensitive keywords in URL",
            f"URL contains: {', '.join(f.suspicious_tokens[:6])}.",
            min(0.15, 0.05 * len(f.suspicious_tokens)),
            "low",
            categories={"communication.credential_theft": 0.4},
        )
    if f.subdomain_depth >= 4:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.depth:{f.host}",
            "Unusually deep subdomain chain",
            f"{f.subdomain_depth} subdomain levels in '{f.host}'.",
            0.1,
            "low",
        )
    if f.scheme == "http" and not f.is_shortener:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.http:{f.host}",
            "Link is not HTTPS",
            "Data sent to this link is not encrypted. Weak signal on its own.",
            0.05,
            "info",
        )
    if f.excessive_encoding:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.obfuscated:{f.host}",
            "Unusually long or heavily encoded URL",
            f"URL length ({f.length} chars) or percent-encoding may conceal parameters or "
            "redirect targets.",
            0.08,
            "low",
        )


def _intel(ctx: AnalysisContext, url: str, host: str, input_id: str, modality: str) -> None:
    s = ctx.settings
    for entry in ctx.blocklist:
        val = entry.get("value", "").lower()
        if val and (val == host or val == registered_domain(host) or val == url.lower()):
            _sig(
                ctx,
                input_id,
                modality,
                f"intel.blocklist:{val}",
                "Listed on Detecto blacklist",
                f"'{val}' is on Detecto's human-reviewed blacklist "
                f"(reviewed {entry.get('reviewedAt', 'n/a')}).",
                0.8,
                "critical",
                kind="verified_external",
                source="Detecto human-reviewed blacklist",
                categories={"other.fake_website": 1.0},
                floor=80,
                external="strong",
                confidence=0.95,
            )

    if s.feeds_enabled:
        store = ti.get_feed_store(s.feeds_dir)
        if not store.available():
            ctx.limit(
                "Threat-intelligence feeds (OpenPhish, Phishing.Database, URLhaus) were not available, so "
                "URLs were not checked against known-phishing lists."
            )
        for hit in store.lookup(url):
            _sig(
                ctx,
                input_id,
                modality,
                f"intel.feed:{hit.source}:{hit.matched}",
                f"Listed in {hit.source}",
                f"{'URL' if hit.match_type == 'url' else 'Host'} '{hit.matched}' appears in "
                f"{hit.source} (feed snapshot {hit.listed_at}).",
                0.6 if hit.community else 0.85,
                "high" if hit.community else "critical",
                kind="verified_external",
                source=hit.source,
                categories={"other.fake_website": 1.0},
                floor=65 if hit.community else 85,
                external="moderate" if hit.community else "strong",
                confidence=0.85 if hit.community else 0.95,
            )
        ctx.output("threat_intel.feeds", None, store.status())

    if s.google_safe_browsing_key:
        ctx.transmit("Google Safe Browsing", "URL (for reputation lookup)")
        try:
            threats = ti.google_safe_browsing(url, s.google_safe_browsing_key)
            if threats:
                _sig(
                    ctx,
                    input_id,
                    modality,
                    f"intel.gsb:{url}",
                    "Flagged by Google Safe Browsing",
                    f"Threat types: {', '.join(threats)}.",
                    0.85,
                    "critical",
                    kind="verified_external",
                    source="Google Safe Browsing",
                    categories={"other.fake_website": 1.0},
                    floor=85,
                    external="strong",
                )
        except httpx.HTTPError as exc:
            ctx.limit(f"Google Safe Browsing lookup failed ({type(exc).__name__}).")
    if s.virustotal_key:
        ctx.transmit("VirusTotal", "URL (for reputation lookup)")
        try:
            stats = ti.virustotal_url(url, s.virustotal_key)
            if stats and stats.get("malicious", 0) + stats.get("suspicious", 0) >= 2:
                n = stats.get("malicious", 0)
                _sig(
                    ctx,
                    input_id,
                    modality,
                    f"intel.vt:{url}",
                    "Flagged by VirusTotal engines",
                    f"{n} engines malicious, {stats.get('suspicious', 0)} suspicious.",
                    0.7 if n >= 3 else 0.45,
                    "high",
                    kind="verified_external",
                    source="VirusTotal",
                    floor=70 if n >= 3 else None,
                    external="strong" if n >= 3 else "moderate",
                )
            elif stats is None:
                ctx.limit("VirusTotal has no record of this URL.")
        except (httpx.HTTPError, KeyError) as exc:
            ctx.limit(f"VirusTotal lookup failed ({type(exc).__name__}).")
    if s.spamhaus_dbl:
        ctx.transmit("Spamhaus DBL (via DNS)", "registered domain name")
        try:
            code = ti.spamhaus_dbl(host)
            if code:
                _sig(
                    ctx,
                    input_id,
                    modality,
                    f"intel.dbl:{host}",
                    "Listed on Spamhaus DBL",
                    f"Spamhaus DBL return code {code}.",
                    0.7,
                    "high",
                    kind="verified_external",
                    source="Spamhaus DBL",
                    floor=70,
                    external="strong",
                )
        except RuntimeError as exc:
            ctx.limit(f"Spamhaus DBL check unavailable: {exc}.")


_SENSITIVE_FIELD_RE = re.compile(
    r"<input[^>]+(?:name|id|placeholder|aria-label)=[\"'][^\"']*\b"
    r"(otp|cvv|pin|card|pan|aadhaar|aadhar|seed|mnemonic|passphrase|recovery)\b",
    re.IGNORECASE,
)


def _page_checks(
    ctx: AnalysisContext, body: bytes, final_host: str, input_id: str, modality: str
) -> dict[str, Any]:
    html = body.decode("utf-8", "replace")[:500_000]
    low = html.lower()
    title_m = re.search(r"<title[^>]*>(.*?)</title>", html, re.IGNORECASE | re.DOTALL)
    title = re.sub(r"\s+", " ", title_m.group(1)).strip()[:150] if title_m else ""
    has_password = bool(re.search(r"<input[^>]+type=[\"']?password", low))
    sensitive_fields = sorted({m.group(1).lower() for m in _SENSITIVE_FIELD_RE.finditer(html)})
    actions = re.findall(r"<form[^>]+action=[\"']?([^\"' >]+)", low)
    foreign_actions = [
        a
        for a in actions
        if a.startswith("http")
        and registered_domain(httpx.URL(a).host or "") != registered_domain(final_host)
    ]
    reg = registered_domain(final_host)
    brands_in_title = [
        b for b in BRANDS if re.search(rf"\b{b}\b", title.lower()) and reg not in BRANDS[b]
    ]
    if has_password and brands_in_title:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.page:{final_host}",
            "Brand login page on wrong domain",
            f"Page titled '{title}' asks for a password but is hosted on '{reg}', not an official "
            f"domain of {', '.join(brands_in_title)}.",
            0.55,
            "critical",
            categories={"other.fake_website": 1.0, "communication.credential_theft": 1.0},
        )
    elif has_password:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.page:{final_host}",
            "Page asks for a password",
            "The linked page contains a password field. Only enter passwords on sites you "
            "navigated to yourself.",
            0.08,
            "low",
        )
    if sensitive_fields and reg not in {d for ds in BRANDS.values() for d in ds}:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.page_sensitive:{final_host}",
            "Page form requests sensitive credentials or ID",
            f"Form fields on '{reg}' ask for: {', '.join(sensitive_fields[:5])}.",
            0.35
            if any(k in sensitive_fields for k in ("otp", "cvv", "pin", "seed", "mnemonic"))
            else 0.22,
            "high"
            if any(k in sensitive_fields for k in ("otp", "cvv", "seed", "mnemonic"))
            else "medium",
            categories={"communication.credential_theft": 1.0},
        )
    if foreign_actions:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.form:{final_host}",
            "Form submits to another domain",
            f"Form data is sent to {registered_domain(httpx.URL(foreign_actions[0]).host or '')}.",
            0.2,
            categories={"communication.credential_theft": 0.6},
        )
    # Inspect visible webpage text with the scam rule engine (catches landing pages without forms)
    visible_text, _ = html_to_text(html)
    page_hits = run_rules(visible_text[:8000])
    # Ordinary sites mention scams too (news, bank safety advice, software listings). One pattern
    # alone is only a hint; it counts fully with a second pattern or a request for secrets.
    telling = {h.rule.id for h in page_hits if h.rule.severity not in ("info", "low")}
    corroborated = len(telling) >= 2 or has_password or bool(sensitive_fields)
    seen_rules: set[str] = set()
    for hit in page_hits:
        if hit.rule.id in seen_rules:
            continue
        seen_rules.add(hit.rule.id)
        _sig(
            ctx,
            input_id,
            modality,
            f"page_rule:{hit.rule.id}:{final_host}",
            f"Linked page: {hit.rule.title}",
            f'On "{final_host}", {hit.rule.description} Matched: "{hit.text[:100]}"',
            min(0.45 if corroborated else 0.08, hit.rule.weight),
            hit.rule.severity if corroborated else "info",
            source=f"Detecto webpage inspection ({RULESET_VERSION})",
            categories=dict(hit.rule.categories),
        )
    if 'http-equiv="refresh"' in low or "window.location" in low:
        ctx.output("url.page_redirect_hint", input_id, True)
    return {
        "title": title,
        "hasPasswordField": has_password,
        "sensitiveFields": sensitive_fields,
        "formActions": actions[:5],
        "pageRuleMatches": sorted(seen_rules),
    }


def _favicon_checks(
    ctx: AnalysisContext, body: bytes, page_url: str, input_id: str, modality: str
) -> dict[str, Any]:
    page_host = httpx.URL(page_url).host or ""
    page_reg = registered_domain(page_host)
    if fav.official_brand(page_host):
        return {"skipped": "page is on an official brand domain"}
    icon = fav.icon_url(body.decode("utf-8", "replace"), page_url)
    if not icon:
        return {}
    out: dict[str, Any] = {"iconUrl": icon[:300]}
    icon_host = httpx.URL(icon).host or ""
    borrowed = fav.official_brand(icon_host)
    if borrowed:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.favicon_hotlink:{page_reg}",
            f"Page uses {borrowed}'s site icon",
            f"The page on '{page_reg}' loads its icon directly from {registered_domain(icon_host)}, "
            f"an official {borrowed} domain. Cloned login pages often keep the original's icon.",
            0.4,
            "high",
            categories={"other.fake_website": 1.0, "other.impersonation": 0.6},
        )
        out["hotlinkedBrand"] = borrowed
        return out
    if registered_domain(icon_host) != page_reg or not fav.references():
        return out  # never contact third-party hosts; nothing to compare without references
    ctx.transmit(f"Target website ({page_host})", "HTTP GET of the site's icon (favicon)")
    res = safe_fetch(
        icon,
        timeout_s=min(3.0, ctx.settings.fetch_timeout_s),
        max_bytes=fav.MAX_ICON_BYTES,
        max_redirects=2,
    )
    if res.error or not res.body or res.truncated:
        out["fetch"] = res.error or "empty or too large"
        return out
    h = fav.dhash(res.body)
    if h is None:
        out["hash"] = None
        return out
    out["hash"] = f"{h:016x}"
    match = fav.closest_brand(h)
    if match:
        brand, distance = match
        out["matchedBrand"], out["distance"] = brand, distance
        _sig(
            ctx,
            input_id,
            modality,
            f"url.favicon_match:{page_reg}",
            f"Site icon copies {brand}'s",
            f"The icon of '{page_reg}' is visually identical to {brand}'s official icon "
            f"({distance}/64 bits differ), but this is not an official {brand} domain "
            f"({', '.join(sorted(BRANDS[brand]))}).",
            0.45,
            "high",
            categories={"other.fake_website": 1.0, "other.impersonation": 0.6},
        )
    return out


def _logo_checks(
    ctx: AnalysisContext,
    body: bytes,
    page_url: str,
    input_id: str,
    modality: str,
    has_password: bool,
) -> dict[str, Any]:
    """Visual brand impersonation from the page's logo images, without rendering the page.

    1. Hotlinked logo: an image loaded straight from a brand's official domain.
    2. Named brand: a logo whose file name or alt text names a brand, on a password page.
    3. Look-alike logo: a small same-site logo whose picture hash matches a brand's icon.
    Third-party hosts other than the brand's own are never contacted.
    """
    page_host = httpx.URL(page_url).host or ""
    page_reg = registered_domain(page_host)
    if fav.official_brand(page_host):
        return {"skipped": "page is on an official brand domain"}
    logos = fav.logo_images(body.decode("utf-8", "replace"), page_url)
    out: dict[str, Any] = {"found": [u[:200] for u, _ in logos]}
    for url, _alt in logos:
        host = httpx.URL(url).host or ""
        borrowed = fav.official_brand(host)
        if borrowed:
            _sig(
                ctx,
                input_id,
                modality,
                f"url.logo_hotlink:{page_reg}",
                f"Page shows {borrowed}'s logo from {borrowed}'s own servers",
                f"'{page_reg}' displays an image loaded directly from {registered_domain(host)}, "
                f"an official {borrowed} domain. Copied login pages often keep the original logo.",
                0.4,
                "high",
                categories={"other.fake_website": 1.0, "other.impersonation": 0.8},
            )
            out["hotlinkedBrand"] = borrowed
            return out
    named = sorted({b for u, alt in logos for b in fav.brands_named(httpx.URL(u).path + " " + alt)})
    if named and has_password:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.logo_named:{page_reg}",
            f"Login page shows a {named[0]} logo on another domain",
            f"The page on '{page_reg}' asks for a password and shows a logo named after "
            f"{', '.join(named)}, but it is not an official domain of that brand.",
            0.4,
            "high",
            categories={"other.fake_website": 1.0, "communication.credential_theft": 0.8},
        )
        out["namedBrands"] = named
    if not fav.references():
        return out
    checked = 0
    for url, _alt in logos:
        if registered_domain(httpx.URL(url).host or "") != page_reg:
            continue  # never contact third-party hosts
        if not httpx.URL(url).path.lower().endswith(fav.BITMAP_EXT) or checked >= 2:
            continue
        checked += 1
        ctx.transmit(f"Target website ({page_host})", "HTTP GET of a logo image")
        res = safe_fetch(
            url,
            timeout_s=min(3.0, ctx.settings.fetch_timeout_s),
            max_bytes=300_000,
            max_redirects=2,
        )
        h = fav.dhash(res.body) if res.body and not res.error and not res.truncated else None
        match = fav.closest_brand(h) if h is not None else None
        if match:
            brand, distance = match
            _sig(
                ctx,
                input_id,
                modality,
                f"url.logo_match:{page_reg}",
                f"Logo copies {brand}'s",
                f"A logo on '{page_reg}' is visually identical to {brand}'s official icon "
                f"({distance}/64 bits differ), but this is not an official {brand} domain.",
                0.45,
                "high",
                categories={"other.fake_website": 1.0, "other.impersonation": 0.8},
            )
            out["matchedBrand"], out["distance"] = brand, distance
            break
    return out


# Only organisations verified by a registry can get these, so the model is not asked about them.
RESTRICTED_SUFFIXES = (".gov.in", ".nic.in", ".bank.in", ".gov", ".ac.in")


def _link_model(
    ctx: AnalysisContext, f: UrlFeatures, input_id: str, modality: str
) -> dict[str, Any]:
    """Machine-learning opinion on how the link is written (no network access)."""
    model = load_feature_models(ctx.settings.models_dir).get("url")
    if model is None:
        return {"available": False}
    if (
        fav.official_brand(f.host)
        or f.registered_domain in RELATED_OFFICIAL
        or f".{f.host}".endswith(RESTRICTED_SUFFIXES)
    ):
        return {"skipped": "official or registry-restricted domain"}
    p = model.probability(f.normalized)
    ctx.model_versions["link_model"] = model.version
    warn_at = float(model.meta["warn_at"])
    if p >= warn_at:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.model:{f.host}",
            "Link is built like known phishing links",
            f"The link model gives '{f.host}' a {p:.0%} phishing likelihood from the way the link is "
            "written (words, length, symbols). It has not looked at the page itself.",
            0.35,
            "medium",
            kind="model_inference",
            source=f"Detecto link model {model.version}",
            categories={"other.fake_website": 0.8},
            confidence=p,
        )
    return {"probability": round(p, 4), "warnAt": warn_at, "version": model.version}


def analyze_url(
    ctx: AnalysisContext, url: str, input_id: str, modality: str = "url", depth: int = 0
) -> None:
    try:
        f = url_features(url)
    except ValueError:
        ctx.limit(f"Could not parse URL '{url[:80]}'.")
        return
    ctx.entity("url", f.normalized, input_id)
    if not f.is_ip_host:
        ctx.entity("domain", f.registered_domain, input_id)
    lexical_signals(ctx, f, input_id, modality)
    _intel(ctx, f.normalized, f.host, input_id, modality)
    out: dict[str, Any] = {"features": asdict(f)}
    out["model"] = _link_model(ctx, f, input_id, modality)

    s = ctx.settings
    if not s.network_lookups:
        ctx.limit(
            "Live network checks (DNS, registration data, TLS, page fetch) are disabled in "
            "this deployment."
        )
        ctx.output("url", input_id, out)
        return

    try:
        validate_url(f.normalized)
    except SSRFBlocked as exc:
        out["blocked"] = str(exc)
        ctx.limit(f"URL '{f.host}' was not fetched: {exc}. Live checks skipped (SSRF protection).")
        ctx.output("url", input_id, out)
        return

    # Domain intelligence (DNS, RDAP, TLS) runs in the background while the page is fetched:
    # both are network waits, so overlapping them roughly halves the time a link check takes.
    intel_future: Future[DomainIntel] | None = None
    if not f.is_ip_host and depth == 0:
        ctx.transmit("DNS resolver", "domain name (A/MX/TXT records)")
        ctx.transmit("rdap.org (registration data)", "registered domain name and host IP")
        intel_future = _NET.submit(domain_intel, f.host, timeout=min(4.0, s.fetch_timeout_s))

    ctx.transmit(
        f"Target website ({f.host})",
        "HTTP GET of the submitted URL (no cookies, no JavaScript, redirects re-checked)",
    )
    with ctx.timed("url.fetch"):
        res = safe_fetch(
            f.normalized,
            timeout_s=s.fetch_timeout_s,
            max_bytes=s.fetch_max_bytes,
            max_redirects=s.fetch_max_redirects,
        )
    out["fetch"] = {
        "status": res.status,
        "finalUrl": res.final_url,
        "redirectChain": res.redirect_chain,
        "error": res.error,
        "blocked": res.blocked,
        "elapsedMs": round(res.elapsed_ms, 1),
    }
    if res.blocked:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.redirect_internal:{f.host}",
            "Redirects to an internal network address",
            f"A redirect pointed to a blocked destination ({res.error}). Blocked by SSRF guard.",
            0.25,
            "medium",
        )
    elif res.error:
        ctx.limit(f"Could not fetch '{f.host}' ({res.error}); page content was not checked.")
    final_host = httpx.URL(res.final_url).host or f.host
    if res.redirect_chain and registered_domain(final_host) != f.registered_domain:
        _sig(
            ctx,
            input_id,
            modality,
            f"url.redirect:{f.host}",
            "Redirects to a different domain",
            f"'{f.host}' redirects to '{final_host}' " f"({len(res.redirect_chain)} hop(s)).",
            0.12 if f.is_shortener else 0.15,
            "low",
        )
        if depth == 0 and not res.blocked:
            analyze_url(ctx, res.final_url, input_id, modality, depth=1)
    if res.status and res.body and "html" in res.content_type.lower():
        out["page"] = _page_checks(ctx, res.body, final_host, input_id, modality)
        with ctx.timed("url.favicon"):
            out["favicon"] = _favicon_checks(ctx, res.body, res.final_url, input_id, modality)
            out["logos"] = _logo_checks(
                ctx, res.body, res.final_url, input_id, modality, out["page"]["hasPasswordField"]
            )

    if intel_future is not None:
        with ctx.timed("url.domain_intel_wait"):
            info = intel_future.result()
        out["domain"] = info.to_dict()
        for err in info.errors:
            ctx.limit(f"{f.registered_domain}: {err}.")
        if info.resolves is False:
            _sig(
                ctx,
                input_id,
                modality,
                f"domain.nx:{f.host}",
                "Domain does not resolve",
                f"'{f.host}' has no DNS address. It may be taken down, not yet live, or "
                "mistyped. Context-dependent.",
                0.08,
                "info",
            )
        if info.age_days is not None and info.age_days < 30:
            _sig(
                ctx,
                input_id,
                modality,
                f"domain.age:{f.registered_domain}",
                "Recently registered domain",
                f"'{f.registered_domain}' was registered {info.age_days:.0f} days ago "
                f"({info.registration_date}, via {info.rdap_source}). New domains are common in "
                "phishing but many legitimate sites are new too: weak signal only.",
                0.22 if info.age_days < 7 else 0.15,
                "low",
                kind="verified_external",
                source=f"RDAP ({info.rdap_source})",
                external="weak",
                confidence=0.9,
            )
        tls = info.tls or {}
        if f.scheme == "https" and tls and not tls.get("ok"):
            _sig(
                ctx,
                input_id,
                modality,
                f"domain.tls:{f.host}",
                "TLS certificate problem",
                f"TLS check failed: {tls.get('error')}.",
                0.18,
                "medium",
            )
        elif (
            tls.get("ok")
            and tls.get("cert_age_days") is not None
            and float(tls["cert_age_days"]) < 7
            and info.age_days is not None
            and info.age_days < 30
        ):
            _sig(
                ctx,
                input_id,
                modality,
                f"domain.new_cert:{f.registered_domain}",
                "Brand-new domain with newly issued TLS certificate",
                f"Domain '{f.registered_domain}' ({info.age_days:.0f} days old) has a TLS "
                f"certificate issued {float(tls['cert_age_days']):.1f} days ago by "
                f"{tls.get('issuer') or 'unknown issuer'}.",
                0.12,
                "low",
                kind="verified_external",
                source="TLS handshake & RDAP",
                external="weak",
            )
    ctx.output("url", f"{input_id}:{f.host}", out)


def analyze_urls(ctx: AnalysisContext, urls: list[str], input_id: str, modality: str) -> None:
    if len(urls) > MAX_URLS:
        ctx.limit(f"{len(urls)} URLs found in {input_id}; only the first {MAX_URLS} were analysed.")
    batch = urls[:MAX_URLS]
    if len(batch) == 1:
        analyze_url(ctx, batch[0], input_id, modality)
        return
    # Several links in one message are checked concurrently (each is mostly network waiting).
    with ThreadPoolExecutor(max_workers=4, thread_name_prefix="url") as pool:
        for fut in [pool.submit(analyze_url, ctx, u, input_id, modality) for u in batch]:
            fut.result()
