"""Text scam module: rule layer, obfuscation/impersonation checks, and trained classifier."""

import re

from app.core.context import AnalysisContext, Signal, Span
from app.modules.rules import RULESET_VERSION, run_rules
from app.modules.text_model import load_text_model
from app.modules.url_features import BRANDS
from app.recognition.entities import registered_domain
from app.xai.linear import linear_contributions, locate_feature

MIN_WORDS_FOR_MODEL = 3
_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\u202a-\u202e\u2060\ufeff]")
_SPACED_WORD_RE = re.compile(r"\b(?:[a-zA-Z][.\-_\s]){2,}[a-zA-Z]\b")
_WEBMAIL = {
    "gmail.com",
    "yahoo.com",
    "yahoo.co.in",
    "outlook.com",
    "hotmail.com",
    "live.com",
    "rediffmail.com",
    "proton.me",
    "protonmail.com",
    "icloud.com",
}


def _deobfuscate(text: str) -> tuple[str, bool]:
    """Strip zero-width characters and collapse obfuscated spacing like 'O.T.P' or 'O T P'."""
    stripped = _ZERO_WIDTH_RE.sub("", text)
    had_zw = stripped != text

    def collapse(m: re.Match[str]) -> str:
        letters = re.sub(r"[.\-_\s]", "", m.group(0))
        if letters.lower() in {
            "otp",
            "pin",
            "cvv",
            "upi",
            "kyc",
            "pan",
            "apk",
            "atm",
            "sms",
            "url",
        }:
            return letters
        return m.group(0)

    collapsed = _SPACED_WORD_RE.sub(collapse, stripped)
    return collapsed, (had_zw or collapsed != text)


def analyze_text(ctx: AnalysisContext, input_id: str, text: str, modality: str = "text") -> None:
    text = text[: ctx.settings.max_text_chars]
    if not text.strip():
        return
    ctx.model_versions["rules"] = RULESET_VERSION

    with ctx.timed("text.rules"):
        hits = run_rules(text)
        clean_text, was_obfuscated = _deobfuscate(text)
        extra_hits = run_rules(clean_text) if was_obfuscated else []
    seen: set[str] = set()
    for hit in hits:
        ctx.spans.append(Span(input_id, hit.start, hit.end, hit.rule.title, hit.rule.weight))
        if hit.rule.id in seen:
            continue
        seen.add(hit.rule.id)
        ctx.add_signal(
            Signal(
                module="text.rules",
                kind="rule_match",
                group=f"rule:{hit.rule.id}",
                title=hit.rule.title,
                reason=f'{hit.rule.description} Matched: "{hit.text[:120]}"',
                source=f"Detecto rule set ({RULESET_VERSION})",
                strength=hit.rule.weight,
                confidence=0.9,
                severity=hit.rule.severity,
                modality=modality,
                input_id=input_id,
                categories=dict(hit.rule.categories),
            )
        )
    hidden_rules = [h for h in extra_hits if h.rule.id not in seen]
    for hit in hidden_rules:
        seen.add(hit.rule.id)
        ctx.add_signal(
            Signal(
                module="text.rules",
                kind="rule_match",
                group=f"rule:{hit.rule.id}",
                title=hit.rule.title,
                reason=f'{hit.rule.description} Matched after de-obfuscation: "{hit.text[:120]}"',
                source=f"Detecto rule set ({RULESET_VERSION})",
                strength=hit.rule.weight,
                confidence=0.88,
                severity=hit.rule.severity,
                modality=modality,
                input_id=input_id,
                categories=dict(hit.rule.categories),
            )
        )
    if was_obfuscated and (hidden_rules or _ZERO_WIDTH_RE.search(text)):
        ctx.add_signal(
            Signal(
                module="text.obfuscation",
                kind="rule_match",
                group=f"text.obfuscation:{input_id}",
                title="Text uses obfuscation or hidden characters",
                reason="Hidden zero-width characters or spaced-out keywords (e.g. 'O.T.P') were "
                "used, a common spam-filter evasion technique.",
                source=f"Detecto rule set ({RULESET_VERSION})",
                strength=0.25,
                confidence=0.9,
                severity="medium",
                modality=modality,
                input_id=input_id,
                categories={"communication.phishing": 0.6},
            )
        )

    # Brand impersonation via free webmail (e.g. "HDFC Support <[email@gmail.com]>")
    low_clean = clean_text.lower()
    email_domains = [
        registered_domain(dom) for dom in re.findall(r"@([a-z0-9.-]+\.[a-z]{2,24})", low_clean)
    ]
    webmail_hits = [dom for dom in email_domains if dom in _WEBMAIL]
    if webmail_hits:
        claimed = [b for b in BRANDS if re.search(rf"\b{b}\b", low_clean)]
        if claimed:
            ctx.add_signal(
                Signal(
                    module="text.brand_webmail",
                    kind="rule_match",
                    group=f"text.brand_webmail:{claimed[0]}",
                    title="Known brand paired with personal webmail",
                    reason=f"Message references '{claimed[0]}' alongside a free webmail address "
                    f"({webmail_hits[0]}). Official organisations use their own domains.",
                    source=f"Detecto rule set ({RULESET_VERSION})",
                    strength=0.35,
                    confidence=0.85,
                    severity="high",
                    modality=modality,
                    input_id=input_id,
                    categories={"other.impersonation": 1.0},
                )
            )
    ctx.output(
        "text.rules", input_id, [{"rule": h.rule.id, "start": h.start, "end": h.end} for h in hits]
    )

    excl = text.count("!")
    letters = [c for c in text if c.isalpha()]
    caps_ratio = sum(c.isupper() for c in letters) / len(letters) if len(letters) > 40 else 0.0
    ctx.output(
        "text.stats",
        input_id,
        {
            "chars": len(text),
            "words": len(text.split()),
            "lines": text.count("\n") + 1,
            "exclamations": excl,
            "capsRatio": round(caps_ratio, 3),
            "obfuscated": was_obfuscated,
        },
    )
    if excl >= 4 or caps_ratio > 0.6:
        ctx.add_signal(
            Signal(
                module="text.style",
                kind="rule_match",
                group="style",
                title="Shouting style",
                reason=f"{excl} exclamation marks; {caps_ratio:.0%} capital letters. Weak signal.",
                source=f"Detecto rule set ({RULESET_VERSION})",
                strength=0.06,
                confidence=0.6,
                severity="info",
                modality=modality,
                input_id=input_id,
            )
        )

    model = load_text_model(ctx.settings.models_dir)
    if model is None:
        ctx.limit(
            "The text classifier is not installed (run training/train_text_model.py); "
            "text was checked with rules only."
        )
        return
    if len(text.split()) < MIN_WORDS_FOR_MODEL:
        ctx.limit(f"Text input {input_id} is too short for the classifier; rules only.")
        return

    with ctx.timed("text.model"):
        score = model.score(text)
        contribs = linear_contributions(model.vectorizer, model.clf, text)
    ctx.model_versions["text_classifier"] = model.version
    ctx.model_confidences.append(max(score, 1 - score))
    ctx.limit(
        "The text classifier was trained on the UCI SMS Spam Collection (English SMS). Its "
        "accuracy on other languages and on regional scam formats has not been measured."
    )
    ctx.output("text.model", input_id, {"score": round(score, 4), "version": model.version})

    for c in contribs:
        ctx.contributions.append(
            {
                "feature": c.feature,
                "contribution": round(c.contribution, 4),
                "module": "text.model",
                "inputId": input_id,
            }
        )
        if c.contribution > 0.15:
            for start, end in locate_feature(text, c.feature):
                ctx.spans.append(
                    Span(input_id, start, end, f"model: '{c.feature}'", round(c.contribution, 3))
                )

    if score >= 0.5:
        strength = min(0.6, (score - 0.5) * 1.2)
        top = ", ".join(f"'{c.feature}'" for c in contribs if c.contribution > 0)[:200]
        ctx.add_signal(
            Signal(
                module="text.model",
                kind="model_inference",
                group="text.model",
                title="Message resembles known spam/scam messages",
                reason=(
                    f"Classifier score {score:.2f} (calibrated on SMS spam data; this is not a "
                    f"fraud probability). Most influential terms: {top or 'n/a'}."
                ),
                source=f"Detecto text classifier {model.version}",
                strength=strength,
                confidence=max(score, 1 - score),
                severity="medium" if score < 0.85 else "high",
                modality=modality,
                input_id=input_id,
                categories={"communication.phishing": 0.6},
            )
        )
