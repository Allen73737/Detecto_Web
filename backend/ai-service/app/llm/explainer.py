"""Optional LLM explainer (feature-flagged, off by default).

It may ONLY rephrase findings the detection pipeline already established. Output is validated
(no new numbers, no new accusations, bounded length); anything suspicious falls back to the
deterministic template. Every call is recorded as an external transmission.
"""

import re
from typing import Any

import httpx

from app.core.context import AnalysisContext

SYSTEM = (
    "You rewrite security analysis results for non-technical readers. Use ONLY the facts given. "
    "Do not add reasons, numbers, company names or claims. Never call any organisation "
    "fraudulent. Never say content is safe. Keep the same verdict. Maximum 90 words, plain text."
)
FORBIDDEN = re.compile(
    r"\b(guarantee[sd]?|definitely|100%|is safe|totally safe|fraudulent "
    r"company|scam company|is a fraud)\b",
    re.IGNORECASE,
)


def _numbers(s: str) -> set[str]:
    return set(re.findall(r"\d+(?:\.\d+)?", s))


def validate(output: str, facts: str) -> bool:
    if not output or len(output) > 900 or FORBIDDEN.search(output):
        return False
    return _numbers(output) <= _numbers(facts)


def rephrase(
    ctx: AnalysisContext, template: str, findings: list[dict[str, Any]], verdict: str
) -> tuple[str, str]:
    s = ctx.settings
    if not (s.llm_provider and s.llm_base_url and s.llm_model):
        return template, "template"
    facts = template + "\n" + "\n".join(f"- {f['title']}: {f['description']}" for f in findings[:6])
    local = s.llm_provider == "ollama" or "localhost" in s.llm_base_url
    ctx.transmit(
        "Local LLM (Ollama)" if local else f"LLM provider ({s.llm_provider})",
        "redacted findings and template summary (no raw submission)",
    )
    try:
        resp = httpx.post(
            s.llm_base_url.rstrip("/") + "/chat/completions",
            headers={"Authorization": f"Bearer {s.llm_api_key}"} if s.llm_api_key else {},
            json={
                "model": s.llm_model,
                "temperature": 0.2,
                "max_tokens": 220,
                "messages": [
                    {"role": "system", "content": SYSTEM},
                    {"role": "user", "content": f"Verdict: {verdict}\nFacts:\n{facts}"},
                ],
            },
            timeout=s.llm_timeout_s,
        )
        resp.raise_for_status()
        text = str(resp.json()["choices"][0]["message"]["content"]).strip()
    except (httpx.HTTPError, KeyError, IndexError, ValueError) as exc:
        ctx.limit(f"LLM explainer unavailable ({type(exc).__name__}); template summary used.")
        return template, "template"
    if not validate(text, facts):
        ctx.limit(
            "LLM output failed validation (added facts or forbidden claims); template "
            "summary used."
        )
        return template, "template"
    return text, "llm"
