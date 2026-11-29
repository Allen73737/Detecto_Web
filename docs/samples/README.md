# Sample inputs (SAMPLES — not real data)

Fabricated for demos and tests. Domains use the reserved `.example` TLD; the "executable" in the ZIP
is 66 bytes of padding with an `MZ` header (not a program). Regenerate with `generate_samples.py`.

| File | What it demonstrates |
|---|---|
| `scam_sms.txt` | KYC / account-block / OTP request with a lookalike bank link |
| `safe_sms.txt` | Ordinary message → low risk (not "safe") |
| `scam_screenshot.png` | Same scam as an image → OCR |
| `upi_payment_qr.png` | UPI payment-request QR code |
| `fake_offer_letter.pdf` / `.docx` | Job offer demanding a training fee |
| `phishing_email.eml` | SPF/DMARC fail, display-name spoof, link-text mismatch, Reply-To mismatch |
| `evidence_bundle.zip` | Archive with a text message and a disguised executable |
| `corrupt_image.png` | Unreadable file → inconclusive |
