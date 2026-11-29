"""Investigation assistant.

A deterministic tool-orchestrating agent: it plans which EXISTING detection tools to call for
the entities in a case, calls them, and sorts the results into three separate sections:
  - verified facts    (externally checked observations, each with a source)
  - model inferences  (classifier / rule / heuristic interpretations, each with its basis)
  - unresolved questions (what could not be checked and why)
It never guesses free-form and never labels an organisation fraudulent from weak signals.
"""

import time
from datetime import UTC, datetime
from typing import Any

from app.core.config import Settings
from app.modules.categories import label
from app.modules.domain import domain_intel
from app.modules.threat_intel import get_feed_store
from app.modules.url_features import lookalike

MAX_DOMAINS = 6
MAX_URLS = 15


def investigate(
    settings: Settings, case: dict[str, Any], evidence: list[dict[str, Any]]
) -> dict[str, Any]:
    facts: list[dict[str, Any]] = []
    inferences: list[dict[str, Any]] = []
    unresolved: list[dict[str, str]] = []
    calls: list[dict[str, Any]] = []
    transmissions: list[dict[str, str]] = []

    def call(tool: str, arg: str, fn: Any) -> Any:
        t0 = time.perf_counter()
        try:
            out = fn()
            calls.append(
                {
                    "tool": tool,
                    "input": arg,
                    "outcome": "ok",
                    "durationMs": round((time.perf_counter() - t0) * 1000, 1),
                }
            )
            return out
        except Exception as exc:  # noqa: BLE001 - recorded as unresolved, never hidden
            calls.append(
                {
                    "tool": tool,
                    "input": arg,
                    "outcome": f"failed ({type(exc).__name__})",
                    "durationMs": round((time.perf_counter() - t0) * 1000, 1),
                }
            )
            unresolved.append(
                {
                    "question": f"What does {tool} report for '{arg}'?",
                    "why": f"The lookup failed ({type(exc).__name__}).",
                }
            )
            return None

    # 1. Gather entities and per-report inferences
    entities: dict[tuple[str, str], set[str]] = {}
    for idx, ev in enumerate(evidence, 1):
        ref = f"E{idx}"
        rep = ev.get("report") or {}
        for ent in rep.get("entities", []):
            entities.setdefault((ent["type"], ent["value"]), set()).add(ref)
        if rep:
            score = rep.get("riskScore")
            inferences.append(
                {
                    "statement": f"{ref} ({ev.get('label') or 'evidence'}) was rated "
                    f"'{rep.get('verdict')}'"
                    + (f" with heuristic risk score {score:.0f}/100" if score is not None else "")
                    + f"; most likely category: {label(rep['category']['primary'])}.",
                    "basis": "Detecto fusion of rule matches, classifier output and checks in that "
                    "report (risk score is not a probability).",
                    "strength": "moderate"
                    if rep.get("verdict") in ("high", "critical")
                    else "weak",
                }
            )
            for f in rep.get("findings", [])[:3]:
                inferences.append(
                    {
                        "statement": f"{ref}: {f['title']}.",
                        "basis": f["description"],
                        "strength": "weak" if f["severity"] in ("info", "low") else "moderate",
                    }
                )
            for lim in rep.get("limitations", [])[:3]:
                unresolved.append({"question": f"Open check in {ref}", "why": lim})

    # 2. Cross-evidence links (facts about the evidence itself)
    for (etype, value), refs in sorted(entities.items()):
        if len(refs) >= 2:
            facts.append(
                {
                    "statement": f"The {etype} '{value}' appears in {', '.join(sorted(refs))}.",
                    "source": "Case evidence (entity extraction)",
                    "evidenceRefs": sorted(refs),
                }
            )

    # 3. Threat-intel lookups for URLs (local feed match: nothing is sent externally)
    store = get_feed_store(settings.feeds_dir)
    urls = [v for (t, v) in entities if t == "url"][:MAX_URLS]
    if urls and not store.available():
        unresolved.append(
            {
                "question": "Are any of the links on known-phishing lists?",
                "why": "Threat-intelligence feeds are not loaded on this server.",
            }
        )
    for url in urls:
        hits = call("threat_intel.lookup", url, lambda u=url: store.lookup(u)) or []
        for h in hits:
            facts.append(
                {
                    "statement": f"'{h.matched}' is listed in {h.source}.",
                    "source": f"{h.source} (snapshot {h.listed_at})",
                    "evidenceRefs": sorted(entities[("url", url)]),
                }
            )
        if not hits and store.available():
            facts.append(
                {
                    "statement": f"'{url[:100]}' was not found in the loaded threat feeds. "
                    "Absence from a list does not mean a link is safe.",
                    "source": ", ".join(store.available()),
                    "evidenceRefs": sorted(entities[("url", url)]),
                }
            )

    # 4. Domain intelligence (registration, DNS, TLS) + lookalike checks
    domains = [v for (t, v) in entities if t == "domain"][:MAX_DOMAINS]
    for dom in domains:
        brand, reason = lookalike(dom)
        if brand:
            inferences.append(
                {
                    "statement": f"'{dom}' resembles the brand '{brand}'.",
                    "basis": reason or "lookalike heuristic",
                    "strength": "moderate",
                }
            )
        if not settings.network_lookups:
            unresolved.append(
                {
                    "question": f"Who registered '{dom}' and when?",
                    "why": "Live network lookups are disabled on this server.",
                }
            )
            continue
        transmissions.append(
            {
                "service": "rdap.org / DNS resolver",
                "what": f"domain '{dom}'",
                "when": datetime.now(UTC).isoformat(),
            }
        )
        info = call("domain.intel", dom, lambda d=dom: domain_intel(d, timeout=4.0))
        if info is None:
            continue
        if info.registration_date:
            facts.append(
                {
                    "statement": f"'{info.registered_domain}' was registered on "
                    f"{info.registration_date[:10]}"
                    + (f" via {info.registrar}" if info.registrar else "")
                    + ".",
                    "source": f"RDAP ({info.rdap_source})",
                    "evidenceRefs": [],
                }
            )
            if info.age_days is not None and info.age_days < 30:
                inferences.append(
                    {
                        "statement": f"'{info.registered_domain}' is only {info.age_days:.0f} days old.",
                        "basis": "Newly registered domains are common in phishing, but a new domain "
                        "is not proof of fraud.",
                        "strength": "weak",
                    }
                )
        else:
            unresolved.append(
                {
                    "question": f"When was '{info.registered_domain}' registered?",
                    "why": "RDAP returned no registration date (common for some "
                    "country-code TLDs).",
                }
            )
        if info.resolves is False:
            facts.append(
                {
                    "statement": f"'{dom}' does not currently resolve in DNS.",
                    "source": "DNS",
                    "evidenceRefs": [],
                }
            )
        if info.hosting_network:
            facts.append(
                {
                    "statement": f"'{dom}' is hosted on network '{info.hosting_network}'"
                    f" ({info.hosting_country or 'country unknown'}).",
                    "source": "RDAP (IP)",
                    "evidenceRefs": [],
                }
            )
        if info.tls and info.tls.get("ok"):
            facts.append(
                {
                    "statement": f"'{dom}' presents a valid TLS certificate issued by "
                    f"{info.tls.get('issuer') or 'unknown issuer'}. A valid "
                    "certificate does not mean the site is trustworthy.",
                    "source": "TLS handshake",
                    "evidenceRefs": [],
                }
            )

    # 5. Entities that no free tool can verify
    for (etype, value), refs in sorted(entities.items()):
        if etype in ("phone", "upi", "crypto_wallet"):
            unresolved.append(
                {
                    "question": f"Who controls the {etype.replace('_', ' ')} '{value}' "
                    f"({', '.join(sorted(refs))})?",
                    "why": "No free, public registry is available to verify ownership. Report it to "
                    "your bank / cybercrime.gov.in so authorities can trace it.",
                }
            )
    if not evidence:
        unresolved.append(
            {
                "question": "What evidence belongs to this case?",
                "why": "No evidence has been attached yet.",
            }
        )

    return {
        "caseId": case.get("id"),
        "generatedAt": datetime.now(UTC).isoformat(),
        "verifiedFacts": facts,
        "inferences": inferences,
        "unresolved": unresolved,
        "toolCalls": calls,
        "externalTransmissions": transmissions,
        "method": "deterministic tool orchestration (no free-form generation)",
        "disclaimer": "Inferences are not findings of fact. Detecto does not determine whether "
        "any person or organisation committed fraud.",
    }
