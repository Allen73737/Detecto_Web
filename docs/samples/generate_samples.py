"""Generate SAMPLE inputs for demos and tests. All content is fabricated for demonstration,
uses reserved .example / .test domains or well-known safe sites, and contains no malware.

Run with the AI service venv:  backend/ai-service/.venv/Scripts/python docs/samples/generate_samples.py
"""

import io
import zipfile
from pathlib import Path

import qrcode
from docx import Document
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).parent

SCAM_SMS = ("SAMPLE (demo): Dear Customer, your SBI account will be blocked today due to pending "
            "KYC. Update immediately at http://sbi-kyc-update.example/login and share the OTP "
            "sent to you to avoid suspension. Call 9876543210.")
SAFE_SMS = ("SAMPLE (demo): Hi Priya, are we still meeting at the library at 5pm? I will bring "
            "the notes for the data structures exam.")
JOB_SCAM = ("SAMPLE (demo) OFFER LETTER\n\nDear Candidate,\nCongratulations! You have been "
            "selected for the post of Data Entry Executive (work from home) with a salary of "
            "Rs 45,000 per month.\nTo confirm your joining, pay a refundable registration and "
            "training fee of Rs 2,999 to UPI ID hrdesk.jobs@ybl within 24 hours.\nContact HR on "
            "WhatsApp: +91 98765 43210.\nRegards, HR Team, Global Placement Services")


def font(size: int) -> ImageFont.ImageFont | ImageFont.FreeTypeFont:
    for name in ("arial.ttf", "DejaVuSans.ttf", "LiberationSans-Regular.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def screenshot() -> None:
    img = Image.new("RGB", (900, 520), "white")
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, 900, 70], fill=(30, 30, 30))
    d.text((24, 20), "Messages  -  VK-SBIBNK", fill="white", font=font(28))
    y = 110
    for line in ["SAMPLE (demo) message:", "Dear Customer, your SBI account will be",
                 "blocked today due to pending KYC.", "Update immediately at",
                 "http://sbi-kyc-update.example/login", "and share the OTP to avoid suspension."]:
        d.text((40, y), line, fill="black", font=font(30))
        y += 56
    img.save(OUT / "scam_screenshot.png")


def upi_qr() -> None:
    payload = "upi://pay?pa=refund.desk@okaxis&pn=Refund%20Desk&am=4999&tn=Cashback%20refund"
    qrcode.make(payload).save(OUT / "upi_payment_qr.png")


def minimal_pdf(lines: list[str]) -> bytes:
    def esc(s: str) -> str:
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    content = "BT /F1 12 Tf 60 780 Td 16 TL " + " ".join(f"({esc(line)}) Tj T*" for line in lines)
    content += " ET"
    objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R "
        "/Resources << /Font << /F1 5 0 R >> >> >>",
        f"<< /Length {len(content)} >>\nstream\n{content}\nendstream",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
        "<< /Producer (Detecto sample generator) /Title (SAMPLE offer letter) >>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for i, body in enumerate(objs, 1):
        offsets.append(out.tell())
        out.write(f"{i} 0 obj\n{body}\nendobj\n".encode("latin-1"))
    xref = out.tell()
    out.write(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode())
    for off in offsets:
        out.write(f"{off:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n{xref}\n"
              "%%EOF\n".encode())
    return out.getvalue()


def offer_letter_pdf() -> None:
    (OUT / "fake_offer_letter.pdf").write_bytes(minimal_pdf(JOB_SCAM.splitlines()))


def offer_letter_docx() -> None:
    doc = Document()
    for para in JOB_SCAM.split("\n"):
        doc.add_paragraph(para)
    doc.save(OUT / "fake_offer_letter.docx")


def phishing_eml() -> None:
    (OUT / "phishing_email.eml").write_text(
        "Received: from mail.unknown-sender.example (203.0.113.7)\n"
        "Authentication-Results: mx.example.com; spf=fail smtp.mailfrom=paypa1-support.example; "
        "dkim=none; dmarc=fail header.from=paypa1-support.example\n"
        "From: \"PayPal Security\" <security@paypa1-support.example>\n"
        "Reply-To: recover-team@another-domain.example\n"
        "To: you@example.com\n"
        "Subject: SAMPLE (demo): Your account has been suspended\n"
        "Date: Mon, 1 Dec 2025 10:00:00 +0530\n"
        "Message-ID: <sample-1@paypa1-support.example>\n"
        "MIME-Version: 1.0\n"
        "Content-Type: text/html; charset=utf-8\n\n"
        "<html><body><p>Dear customer, we noticed suspicious activity. Your account will be "
        "suspended within 24 hours unless you verify your password.</p>"
        "<p><a href=\"http://paypa1-support.example/verify\">https://www.paypal.com/verify</a>"
        "</p></body></html>\n", encoding="utf-8")


def unreadable() -> None:
    (OUT / "corrupt_image.png").write_bytes(b"\x89PNG\r\n\x1a\n" + b"\x00garbage" * 50)


def archive() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("message.txt", SCAM_SMS)
        zf.writestr("invoice.pdf.exe", b"MZ" + b"\x00" * 64)  # NOT a real program: 66 bytes
    (OUT / "evidence_bundle.zip").write_bytes(buf.getvalue())


def main() -> None:
    (OUT / "scam_sms.txt").write_text(SCAM_SMS, encoding="utf-8")
    (OUT / "safe_sms.txt").write_text(SAFE_SMS, encoding="utf-8")
    screenshot()
    upi_qr()
    offer_letter_pdf()
    offer_letter_docx()
    phishing_eml()
    unreadable()
    archive()
    print("samples written to", OUT)


if __name__ == "__main__":
    main()
