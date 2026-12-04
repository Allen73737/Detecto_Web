"""Extensible scam category taxonomy. Add a category by adding an entry here."""

CATEGORIES: dict[str, str] = {
    "financial.banking": "Banking / KYC fraud",
    "financial.upi": "UPI payment fraud",
    "financial.investment": "Investment fraud",
    "financial.crypto": "Crypto fraud",
    "financial.loan": "Loan fraud",
    "financial.lottery": "Lottery / prize scam",
    "financial.advance_fee": "Advance-fee scam",
    "financial.money_mule": "Money-mule / bank-account rental scheme",
    "recruitment.job_offer": "Fake job offer",
    "recruitment.task_scam": "Task / part-time job scam",
    "recruitment.training_fee": "Job registration or training-fee scam",
    "communication.phishing": "Phishing message",
    "communication.bec": "Business email compromise / payment redirection",
    "communication.credential_theft": "Credential / OTP theft",
    "other.impersonation": "Authority or brand impersonation",
    "other.romance": "Romance scam",
    "other.identity_theft": "Identity theft",
    "other.marketplace": "Marketplace scam",
    "other.tech_support": "Tech-support scam",
    "other.fake_website": "Fake or phishing website",
    "other.malicious_qr": "Malicious QR code",
    "other.delivery": "Fake delivery / parcel scam",
    "other.utility": "Fake utility disconnection notice",
    "other.malware": "Malicious file or attachment",
    "other.extortion": "Sextortion / blackmail",
    "unknown": "No specific category",
}


def label(category_id: str) -> str:
    return CATEGORIES.get(category_id, category_id)
