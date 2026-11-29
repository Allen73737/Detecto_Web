"""PII redaction applied before storage and before any external call.

Redacts: email local parts (domain kept, it is evidence), phone numbers (last 2 digits kept),
payment card numbers (Luhn-valid), bank account numbers, Aadhaar numbers, PAN numbers,
and the numeric part of phone-based UPI IDs. URLs and domains are kept because they are the
primary evidence for scam analysis.
"""

import re
from dataclasses import dataclass

EMAIL_RE = re.compile(r"\b([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b")
# UPI handles have no TLD: name@bank
UPI_RE = re.compile(r"\b([A-Za-z0-9._-]{2,256})@([A-Za-z][A-Za-z0-9]{1,63})\b(?!\.[A-Za-z])")
CARD_RE = re.compile(r"\b(?:\d[ -]?){13,19}\b")
AADHAAR_RE = re.compile(r"\b[2-9]\d{3}[ -]?\d{4}[ -]?\d{4}\b")
PAN_RE = re.compile(r"\b[A-Z]{5}\d{4}[A-Z]\b")
PHONE_RE = re.compile(r"(?<![\w/.@])\+?\(?\d[\d ()-]{8,17}\d(?![\w/@])")
ACCOUNT_RE = re.compile(
    r"(?i)\b(?:a/?c|acct|account)(?:\s*(?:no\.?|number|#))?\s*[:\-]?\s*(\d{9,18})\b"
)


def luhn_ok(digits: str) -> bool:
    total, alt = 0, False
    for ch in reversed(digits):
        d = int(ch)
        if alt:
            d *= 2
            if d > 9:
                d -= 9
        total += d
        alt = not alt
    return total % 10 == 0


@dataclass
class RedactionResult:
    text: str
    counts: dict[str, int]


def mask_digits(s: str, keep_last: int = 2) -> str:
    digits = [i for i, c in enumerate(s) if c.isdigit()]
    keep = set(digits[-keep_last:]) if keep_last else set()
    return "".join("•" if (c.isdigit() and i not in keep) else c for i, c in enumerate(s))


def mask_email(local: str, domain: str) -> str:
    return f"{local[:1]}•••@{domain}"


def redact(text: str) -> RedactionResult:
    counts: dict[str, int] = {}

    def bump(kind: str) -> None:
        counts[kind] = counts.get(kind, 0) + 1

    def email_sub(m: re.Match[str]) -> str:
        bump("email")
        return mask_email(m.group(1), m.group(2))

    def upi_sub(m: re.Match[str]) -> str:
        local = m.group(1)
        if sum(c.isdigit() for c in local) >= 8:
            bump("upi_phone")
            return f"{mask_digits(local)}@{m.group(2)}"
        return m.group(0)

    def card_sub(m: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", m.group(0))
        if 13 <= len(digits) <= 19 and luhn_ok(digits):
            bump("card")
            return mask_digits(m.group(0), 4)
        return m.group(0)

    def aadhaar_sub(m: re.Match[str]) -> str:
        bump("aadhaar")
        return mask_digits(m.group(0), 4)

    def pan_sub(m: re.Match[str]) -> str:
        bump("pan")
        return "•" * 9 + m.group(0)[9]

    def account_sub(m: re.Match[str]) -> str:
        bump("account")
        return m.group(0).replace(m.group(1), mask_digits(m.group(1), 4))

    def phone_sub(m: re.Match[str]) -> str:
        digits = re.sub(r"\D", "", m.group(0))
        if 10 <= len(digits) <= 13:
            bump("phone")
            return mask_digits(m.group(0), 2)
        return m.group(0)

    out = EMAIL_RE.sub(email_sub, text)
    out = UPI_RE.sub(upi_sub, out)
    out = CARD_RE.sub(card_sub, out)
    out = ACCOUNT_RE.sub(account_sub, out)
    out = AADHAAR_RE.sub(aadhaar_sub, out)
    out = PAN_RE.sub(pan_sub, out)
    out = PHONE_RE.sub(phone_sub, out)
    return RedactionResult(out, counts)


def redact_value(entity_type: str, value: str) -> str:
    """Redact a single extracted entity value for storage."""
    if entity_type == "email":
        m = EMAIL_RE.fullmatch(value)
        return mask_email(m.group(1), m.group(2)) if m else value
    if entity_type == "phone":
        return mask_digits(value, 2)
    if entity_type == "upi":
        local, _, handle = value.partition("@")
        if sum(c.isdigit() for c in local) >= 8:
            return f"{mask_digits(local)}@{handle}"
    return value
