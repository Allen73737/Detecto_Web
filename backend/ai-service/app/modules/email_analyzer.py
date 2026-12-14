"""Email (EML) analysis: header authentication, sender mismatches, display-name spoofing,
link/anchor mismatches and attachments. Missing authentication data is a limitation, not a
failure."""

import re
from email.utils import parseaddr
from typing import Any

import httpx

from app.core.context import AnalysisContext, Signal
from app.modules.feature_models import email_text, load_feature_models
from app.modules.url_features import BRANDS
from app.recognition.entities import registered_domain
from app.security.redaction import redact, redact_value

AUTH_RE = re.compile(
    r"\b(spf|dkim|dmarc)=(pass|fail|softfail|neutral|none|temperror|permerror|"
    r"bestguesspass|policy)\b",
    re.IGNORECASE,
)
_FREE_WEBMAIL = {
    "gmail.com",
    "yahoo.com",
    "yahoo.co.in",
    "outlook.com",
    "hotmail.com",
    "live.com",
    "rediffmail.com",
    "proton.me",
    "protonmail.com",
}
_CORP_CLAIM = re.compile(
    r"\b(hr|recruit\w*|support|security|compliance|billing|accounts|helpdesk|admin|bank|customs|"
    r"official|career|interview)\b",
    re.IGNORECASE,
)


def _domain(addr: str) -> str:
    _, email_addr = parseaddr(addr)
    return email_addr.rsplit("@", 1)[-1].lower() if "@" in email_addr else ""


def _sig(
    ctx: AnalysisContext,
    input_id: str,
    group: str,
    title: str,
    reason: str,
    strength: float,
    severity: str,
    categories: dict[str, float] | None = None,
) -> None:
    ctx.add_signal(
        Signal(
            module="email",
            kind="rule_match",
            group=group,
            title=title,
            reason=reason,
            source="Email headers (as received)",
            strength=strength,
            confidence=0.85,
            severity=severity,
            modality="email",
            input_id=input_id,
            categories=categories or {},
        )
    )


def _email_model(ctx: AnalysisContext, input_id: str, subject: str, body: str) -> None:
    """Machine-learning opinion on the wording of the whole email."""
    model = load_feature_models(ctx.settings.models_dir).get("email")
    if model is None or len(body.split()) < 15:
        return
    text = email_text(subject, redact(body).text)
    p = model.probability(text)
    ctx.model_versions["email_model"] = model.version
    ctx.output("email.model", input_id, {"probability": round(p, 4), "version": model.version})
    if p < 0.5:
        return
    words = ", ".join(f"'{w}'" for w in model.top_words(text))
    ctx.add_signal(
        Signal(
            module="email.model",
            kind="model_inference",
            group=f"email.model:{input_id}",
            title="Email is worded like known phishing emails",
            reason=f"The email model gives this wording a {p:.0%} likelihood of phishing or "
            f"advance-fee fraud. Most telling words: {words}.",
            source=f"Detecto email model {model.version}",
            strength=min(0.5, (p - 0.5) * 1.0),
            confidence=p,
            severity="high" if p >= 0.9 else "medium",
            modality="email",
            input_id=input_id,
            categories={"communication.phishing": 1.0},
        )
    )


def analyze_email(ctx: AnalysisContext, input_id: str, ex: dict[str, Any]) -> None:
    hdr = ex.get("headers", {})
    _email_model(ctx, input_id, str(hdr.get("Subject", "")), str(ex.get("body", "")))
    from_name, from_addr = parseaddr(hdr.get("From", ""))
    from_dom = _domain(hdr.get("From", ""))
    reply_dom = _domain(hdr.get("Reply-To", ""))
    return_dom = _domain(hdr.get("Return-Path", ""))
    if from_addr:
        ctx.entity("email", redact_value("email", from_addr), input_id)
    if from_dom:
        ctx.entity("domain", registered_domain(from_dom), input_id)

    auth: dict[str, str] = {}
    for line in ex.get("authentication_results", []):
        for mech, result in AUTH_RE.findall(line):
            auth.setdefault(mech.lower(), result.lower())
    ctx.output(
        "email",
        input_id,
        {
            "fromDomain": from_dom,
            "replyToDomain": reply_dom,
            "returnPathDomain": return_dom,
            "authentication": auth,
            "receivedHops": ex.get("received_count"),
            "hasDkimSignature": ex.get("has_dkim_signature"),
            "attachments": [
                {
                    k: a[k]
                    for k in (
                        "filename",
                        "detectedType",
                        "size",
                        "dangerousExtension",
                        "doubleExtension",
                    )
                }
                for a in ex.get("attachments", [])
            ],
        },
    )

    if not auth:
        ctx.limit(
            "No Authentication-Results header: SPF/DKIM/DMARC could not be evaluated. This "
            "is common for forwarded or exported emails and is NOT a failure."
        )
    for mech in ("spf", "dkim", "dmarc"):
        res = auth.get(mech)
        if res in ("fail", "softfail", "permerror"):
            _sig(
                ctx,
                input_id,
                f"email.auth:{mech}",
                f"{mech.upper()} check {res}",
                f"The receiving server recorded {mech.upper()}={res}: the message may not really "
                f"come from {from_dom or 'the claimed sender'}.",
                0.35 if mech == "dmarc" else 0.25,
                "high",
                {"communication.phishing": 0.8},
            )
        elif res is None and auth:
            ctx.limit(f"{mech.upper()} result not present in the authentication headers.")

    if from_dom and reply_dom and registered_domain(reply_dom) != registered_domain(from_dom):
        _sig(
            ctx,
            input_id,
            "email.replyto",
            "Reply-To differs from sender",
            f"Replies go to '{reply_dom}', not the sender domain '{from_dom}'. A classic "
            "business-email-compromise technique.",
            0.3,
            "medium",
            {"communication.bec": 0.8},
        )
    if from_dom and return_dom and registered_domain(return_dom) != registered_domain(from_dom):
        _sig(
            ctx,
            input_id,
            "email.returnpath",
            "Return-Path differs from sender",
            f"Bounce address domain '{return_dom}' differs from '{from_dom}'. Common for "
            "newsletters and mailing services: weak signal.",
            0.06,
            "info",
        )

    name_low = from_name.lower()
    for brand, official in BRANDS.items():
        if (
            re.search(rf"\b{brand}\b", name_low)
            and from_dom
            and registered_domain(from_dom) not in official
        ):
            _sig(
                ctx,
                input_id,
                "email.display_spoof",
                "Display name impersonates a brand",
                f"Display name '{from_name[:80]}' suggests {brand}, but the address domain is "
                f"'{from_dom}'.",
                0.4,
                "high",
                {"other.impersonation": 1.0},
            )
            break
    if re.search(r"@", from_name) and from_dom and _domain(from_name) not in ("", from_dom):
        _sig(
            ctx,
            input_id,
            "email.name_addr",
            "Fake address in display name",
            f"The display name contains a different email address ('{_domain(from_name)}').",
            0.35,
            "high",
            {"other.impersonation": 0.8},
        )
    if (
        from_dom
        and registered_domain(from_dom) in _FREE_WEBMAIL
        and _CORP_CLAIM.search(f"{from_name} {hdr.get('Subject', '')}")
    ):
        _sig(
            ctx,
            input_id,
            "email.webmail_org",
            "Corporate or official role using free webmail",
            f"Sender claims an organisational/HR/support role ('{from_name[:60] or hdr.get('Subject', '')[:60]}') "
            f"from free webmail '{registered_domain(from_dom)}'.",
            0.25,
            "medium",
            {"other.impersonation": 0.7, "communication.bec": 0.4},
        )

    for link in ex.get("links", [])[:50]:
        href, text = link.get("href", ""), link.get("text", "")
        m = re.search(r"(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", text.lower())
        if href.lower().startswith("http") and m:
            shown = registered_domain(m.group(1))
            actual = registered_domain(httpx.URL(href).host or "")
            if shown and actual and shown != actual:
                _sig(
                    ctx,
                    input_id,
                    f"email.anchor:{actual}",
                    "Link text hides a different domain",
                    f"Link displays '{shown}' but actually goes to '{actual}'.",
                    0.4,
                    "high",
                    {"communication.phishing": 1.0},
                )

    for att in ex.get("attachments", []):
        name = att["filename"]
        if att["dangerousExtension"]:
            _sig(
                ctx,
                input_id,
                f"email.att:{name}",
                "Risky attachment type",
                f"Attachment '{name}' is a type commonly used to deliver malware or phishing "
                "pages. It was inspected but not opened or executed.",
                0.4,
                "high",
                {"other.malware": 1.0},
            )
        if att["doubleExtension"]:
            _sig(
                ctx,
                input_id,
                f"email.dbl:{name}",
                "Attachment uses a double extension",
                f"'{name}' disguises its real file type.",
                0.35,
                "high",
                {"other.malware": 1.0},
            )
        for y in att.get("yara", []):
            _sig(
                ctx,
                input_id,
                f"yara:{y['rule']}:{name}",
                f"YARA rule matched in {name}",
                y["description"],
                0.35,
                y.get("severity", "medium"),
                {"other.malware": 1.0},
            )
