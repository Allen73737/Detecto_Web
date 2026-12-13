"""Tests for upgraded detection depth: modern scam rules, obfuscation, URL path/page checks,
and compound attack-chain correlation."""

from app.core.config import Settings
from app.core.context import AnalysisContext
from app.modules.email_analyzer import analyze_email
from app.modules.rules import run_rules
from app.modules.url import _page_checks
from app.modules.url_features import url_features
from app.pipeline import run_pipeline


def _rule_ids(text: str) -> set[str]:
    return {h.rule.id for h in run_rules(text)}


def test_modern_scam_rules_fire_and_stay_quiet_on_benign() -> None:
    assert "family_emergency" in _rule_ids(
        "Hi mom my phone broke and I am using a new number, urgent send Rs 5000 via UPI"
    )
    assert "fake_debit_alert" in _rule_ids(
        "Rs 49,999 debited from your card. If not done by you call 9876543210 to cancel"
    )
    assert "govt_subsidy_lure" in _rule_ids(
        "Claim your PM Kisan Rs 6000 govt subsidy benefit using this link"
    )
    assert "loan_harassment" in _rule_ids(
        "Repay the loan today or we will send morphed photos to your contacts list"
    )
    assert "crypto_recovery" in _rule_ids(
        "Pay the withdrawal tax fee to unlock your frozen USDT profit"
    )
    assert "telegram_channel_lure" in _rule_ids(
        "Join our VIP Telegram channel for 100% sure-shot banknifty trading calls and profit"
    )
    assert "family_emergency" not in _rule_ids("Hi mom, I reached home safely.")
    assert "fake_debit_alert" not in _rule_ids(
        "Rs 500 debited at Coffee Shop. Available bal Rs 4000."
    )


def test_deobfuscation_and_brand_webmail_in_pipeline(settings: Settings) -> None:
    msg = (
        "HDFC Bank Alert: Please share your O\u200b.\u200bT.P with support.hdfc@gmail.com "
        "to avoid KYC suspension."
    )
    rep = run_pipeline(settings, msg, [])
    titles = {f.title for f in rep.findings}
    assert "Text uses obfuscation or hidden characters" in titles
    assert "Request for OTP, PIN, CVV or password" in titles
    assert "Known brand paired with personal webmail" in titles
    assert rep.verdict in ("high", "critical")
    assert "Detecto analysed 1 input(s)" in rep.executive_summary


def test_url_path_brand_and_dangerous_extension() -> None:
    f1 = url_features("https://cloud-portal.example/sbi/kyc-update")
    assert f1.path_brand == "sbi"
    f2 = url_features("https://cdn.example/downloads/SBI_Rewards.apk")
    assert f2.dangerous_ext == ".apk"
    f_ok = url_features("https://www.sbi.co.in/web/personal-banking")
    assert f_ok.path_brand is None and f_ok.lookalike_brand is None


def test_page_checks_inspect_sensitive_fields_and_visible_text(settings: Settings) -> None:
    ctx = AnalysisContext(settings=settings)
    html = (
        b"<html><title>Account Verification</title><body>"
        b"<p>Your KYC is pending. Pay a processing fee of Rs 500 now.</p>"
        b'<form action="/submit"><input name="otp" type="text"><input name="cvv"></form>'
        b"</body></html>"
    )
    out = _page_checks(ctx, html, "random-verify.example", "in-1", "url")
    assert "otp" in out["sensitiveFields"] and "cvv" in out["sensitiveFields"]
    groups = {s.group for s in ctx.signals}
    assert "url.page_sensitive:random-verify.example" in groups
    assert "page_rule:kyc_update:random-verify.example" in groups


def test_single_keyword_on_an_ordinary_page_is_only_a_hint(settings: Settings) -> None:
    # github.com's home page once listed "rustdesk" and was wrongly rated "limited".
    ctx = AnalysisContext(settings=settings)
    html = (
        b"<html><title>Trending</title><body><p>rustdesk / rustdesk: open source</p></body></html>"
    )
    _page_checks(ctx, html, "code-host.example", "in-1", "url")
    hits = [s for s in ctx.signals if s.group.startswith("page_rule:")]
    assert hits and all(s.strength <= 0.08 and s.severity == "info" for s in hits)


def test_compound_brand_phishing_chain(settings: Settings) -> None:
    rep = run_pipeline(
        settings,
        "Your KYC is pending and account will be blocked. Update at https://bit.ly/3xyzabc",
        [],
    )
    assert any(f.title == "Compound brand-phishing chain detected" for f in rep.findings)


def test_email_corporate_role_from_webmail(settings: Settings) -> None:
    ctx = AnalysisContext(settings=settings)
    analyze_email(
        ctx,
        "in-1",
        {
            "headers": {"From": "HR Recruitment Team <hr.offer@gmail.com>", "Subject": "Offer"},
            "authentication_results": [],
            "links": [],
            "attachments": [],
        },
    )
    assert any(s.group == "email.webmail_org" for s in ctx.signals)
