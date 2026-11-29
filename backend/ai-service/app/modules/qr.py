"""QR payload analysis: URLs go through the URL pipeline; UPI / payment deep links are flagged."""

import re
from urllib.parse import parse_qs, urlsplit

from app.core.context import AnalysisContext, Signal
from app.modules.url import analyze_url
from app.security.redaction import redact_value

PAYMENT_SCHEMES = ("upi:", "phonepe:", "paytmmp:", "gpay:", "tez:", "bitcoin:", "ethereum:")


def analyze_qr_payload(ctx: AnalysisContext, payload: str, input_id: str) -> None:
    p = payload.strip()
    low = p.lower()
    ctx.output("qr.payload", input_id, {"type": _kind(low), "length": len(p)})
    if low.startswith("upi:"):
        q = {k: v[0] for k, v in parse_qs(urlsplit(p).query).items()}
        vpa = q.get("pa", "")
        if vpa:
            ctx.entity("upi", redact_value("upi", vpa), input_id)
        amount = q.get("am")
        desc = (
            f"UPI payment request to {redact_value('upi', vpa) or 'unknown'} "
            f"(payee name: {q.get('pn', 'n/a')[:60]}"
            f"{', amount ₹' + amount if amount else ''})."
        )
        ctx.add_signal(
            Signal(
                module="qr",
                kind="rule_match",
                group="qr.upi",
                title="QR code is a UPI payment request",
                reason=desc + " Scanning a UPI QR code always SENDS money from your account; "
                "you never need to scan a QR code to receive money.",
                source="Detecto QR analyzer",
                strength=0.3 if not amount else 0.38,
                confidence=0.95,
                severity="medium",
                modality="qr",
                input_id=input_id,
                categories={"financial.upi": 1.0, "other.malicious_qr": 0.6},
            )
        )
        ctx.output(
            "qr.upi",
            input_id,
            {
                "vpa": redact_value("upi", vpa),
                "payeeName": q.get("pn"),
                "amount": amount,
                "note": q.get("tn"),
            },
        )
        return
    if low.startswith(PAYMENT_SCHEMES):
        ctx.add_signal(
            Signal(
                module="qr",
                kind="rule_match",
                group="qr.payment",
                title="QR code opens a payment app",
                reason=f"Payload uses the '{low.split(':', 1)[0]}' scheme, which initiates a payment.",
                source="Detecto QR analyzer",
                strength=0.3,
                confidence=0.9,
                severity="medium",
                modality="qr",
                input_id=input_id,
                categories={
                    "financial.crypto"
                    if low.startswith(("bitcoin", "ethereum"))
                    else "financial.upi": 1.0,
                    "other.malicious_qr": 0.5,
                },
            )
        )
        return
    if re.match(r"(?i)^(https?://|www\.)", p):
        analyze_url(ctx, p if "://" in p else "http://" + p, input_id, "qr")
        return
    if low.startswith(("wifi:", "begin:vcard", "mecard:", "tel:", "sms:", "mailto:")):
        ctx.limit(f"QR code in {input_id} contains a {_kind(low)} payload; no URL to check.")
        return
    from app.modules.text import analyze_text

    analyze_text(ctx, input_id, p, "qr")


def _kind(low: str) -> str:
    for prefix, name in (
        ("upi:", "upi"),
        ("http", "url"),
        ("www.", "url"),
        ("wifi:", "wifi"),
        ("begin:vcard", "contact"),
        ("tel:", "phone"),
        ("sms:", "sms"),
        ("mailto:", "email"),
        ("bitcoin:", "crypto"),
        ("ethereum:", "crypto"),
    ):
        if low.startswith(prefix):
            return name
    return "text"
