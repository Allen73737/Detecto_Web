import io
import zipfile

from app.modules.url_features import lookalike, url_features
from app.recognition.entities import extract_entities
from app.recognition.sniff import sniff


def test_magic_bytes_beat_extensions() -> None:
    assert sniff(b"\x89PNG\r\n\x1a\n....").type == "png"
    assert sniff(b"\xff\xd8\xff\xe0rest").type == "jpeg"
    assert sniff(b"%PDF-1.7\n").type == "pdf"
    assert sniff(b"MZ\x90\x00").type == "exe"
    assert not sniff(b"MZ\x90\x00").supported
    assert sniff(b"").type == "empty"
    assert sniff(b"\x00\x01\x02\xff\xfe").type == "unknown"


def test_zip_kinds() -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<x/>")
        zf.writestr("word/document.xml", "<x/>")
    assert sniff(buf.getvalue()).type == "docx"
    buf2 = io.BytesIO()
    with zipfile.ZipFile(buf2, "w") as zf:
        zf.writestr("a.txt", "hi")
    assert sniff(buf2.getvalue()).type == "zip"


def test_text_email_html_detection() -> None:
    eml = b"Received: x\nFrom: a@b.com\nTo: c@d.com\nSubject: hi\n\nbody"
    assert sniff(eml).type == "eml"
    assert sniff(b"<!DOCTYPE html><html><body>x</body></html>").type == "html"
    assert sniff("Hello ₹500 तुम".encode()).type == "text"


def test_entity_extraction() -> None:
    text = (
        "Pay to scam.desk@ybl or call 9876543210. Visit hxxp://bad-site.example/login or "
        "bit.ly/abc123. Email support@paypa1.example. BTC 1BoatSLRHtKNngkdXEeobR76b53LETtpyT"
    )
    types = {(e.type, e.value) for e in extract_entities(text)}
    assert ("upi", "scam.desk@ybl") in types
    assert ("phone", "9876543210") in types
    assert ("url", "http://bad-site.example/login") in types
    assert ("url", "http://bit.ly/abc123") in types
    assert ("email", "support@paypa1.example") in types
    assert any(t == "crypto_wallet" for t, _ in types)


def test_url_features_and_lookalikes() -> None:
    f = url_features("http://paypa1-secure-login.example/verify")
    assert f.lookalike_brand == "paypal"
    assert "verify" in f.suspicious_tokens
    assert url_features("http://192.168.0.1/").is_ip_host
    assert url_features("https://bit.ly/x").is_shortener
    assert lookalike("www.paypal.com") == (None, None)
    assert lookalike("pineapple.com") == (None, None)  # no substring false positive
    assert lookalike("s3.amazonaws.com") == (None, None)
    assert lookalike("xn--pypal-4ve.com")[0] == "paypal"  # Cyrillic 'а' homoglyph
    assert lookalike("sbi-kyc-update.example")[0] == "sbi"
