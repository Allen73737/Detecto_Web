import io
import zipfile
from pathlib import Path

from app.core.config import Settings
from app.core.context import AnalysisContext, Signal
from app.fusion.engine import band, fuse
from app.modules.rules import run_rules
from app.pipeline import run_pipeline


def rule_ids(text: str) -> set[str]:
    return {h.rule.id for h in run_rules(text)}


def test_rules_detect_known_patterns() -> None:
    assert "credential_request" in rule_ids("Please share the OTP sent to your phone")
    assert "upi_pin_receive" in rule_ids("Enter your UPI PIN to receive the cashback of Rs 500")
    assert "job_fee" in rule_ids("Pay a refundable training fee of Rs 2000 to confirm joining")
    assert "authority_threat" in rule_ids("This is CBI. A case is registered; digital arrest")
    assert "task_scam" in rule_ids("Like YouTube videos and earn Rs 150 commission daily")


def test_rules_respect_negation() -> None:
    # Legit bank SMS warn users not to share OTPs: must not trigger credential_request
    assert "credential_request" not in rule_ids("OTP is 482910. Do not share it with anyone.")


def ctx(settings: Settings, *signals: Signal) -> AnalysisContext:
    c = AnalysisContext(settings=settings)
    for s in signals:
        c.add_signal(s)
    return c


def sig(group: str, strength: float, **kw: object) -> Signal:
    base = dict(
        module="t",
        kind="rule_match",
        group=group,
        title=group,
        reason="r",
        source="s",
        strength=strength,
        confidence=1.0,
        severity="medium",
        modality="text",
    )
    base.update(kw)
    return Signal(**base)  # type: ignore[arg-type]


INPUT = [
    {
        "id": "in-1",
        "kind": "text",
        "status": "analyzed",
        "detectedModalities": ["text"],
        "textChars": 200,
    }
]


def test_fusion_noisy_or_and_bands(settings: Settings) -> None:
    r = fuse(ctx(settings, sig("a", 0.5), sig("b", 0.5)), INPUT)
    assert r.risk_score == 75.0 and r.verdict == "high"
    assert band(19.9) == "low" and band(20) == "limited" and band(80) == "critical"


def test_fusion_groups_do_not_double_count(settings: Settings) -> None:
    r = fuse(ctx(settings, sig("a", 0.5), sig("a", 0.5)), INPUT)
    assert r.risk_score == 50.0


def test_fusion_hard_evidence_floor_and_external_strength(settings: Settings) -> None:
    r = fuse(
        ctx(settings, sig("feed", 0.1, floor=85, external="strong", kind="verified_external")),
        INPUT,
    )
    assert r.risk_score == 85 and r.verdict == "critical"
    assert r.external_evidence_strength == "strong"


def test_fusion_inconclusive_when_nothing_analyzed(settings: Settings) -> None:
    r = fuse(
        ctx(settings),
        [
            {
                "id": "in-1",
                "kind": "image",
                "status": "unreadable",
                "detectedModalities": ["image"],
                "textChars": 0,
            }
        ],
    )
    assert r.verdict == "inconclusive" and r.risk_score is None


def test_fusion_keeps_four_quantities_separate(settings: Settings) -> None:
    c = ctx(settings, sig("a", 0.6))
    c.model_confidences.append(0.97)
    r = fuse(c, INPUT)
    assert r.model_confidence == 0.97
    assert r.risk_score == 60.0  # not derived from model confidence
    assert r.external_evidence_strength == "none"


def test_pipeline_scam_sms_full_report(settings: Settings, samples: Path) -> None:
    rep = run_pipeline(settings, (samples / "scam_sms.txt").read_text(), [])
    assert rep.verdict in ("high", "critical")
    assert rep.fraud_probability is None or 0 <= rep.fraud_probability <= 1
    assert rep.findings and rep.evidence and rep.recommended_actions
    assert rep.explanations.highlighted_spans
    ev_ids = {e.id for e in rep.evidence}
    for f in rep.findings:  # every finding traces to evidence
        assert set(f.supporting_evidence_ids) <= ev_ids
    text = rep.inputs[0].redacted_text or ""
    assert "9876543210" not in text  # phone redacted before storage
    for sp in rep.explanations.highlighted_spans:
        assert 0 <= sp.start < sp.end <= len(text)


def test_pipeline_unreadable_file_is_never_safe(settings: Settings, samples: Path) -> None:
    rep = run_pipeline(settings, None, [("x.png", (samples / "corrupt_image.png").read_bytes())])
    assert rep.inputs[0].status == "unreadable"
    assert rep.verdict == "inconclusive" and rep.risk_score is None
    assert "not a sign that the content is safe" in rep.executive_summary


def test_pipeline_unsupported_type(settings: Settings) -> None:
    rep = run_pipeline(settings, None, [("song.rar", b"Rar!\x1a\x07\x00rest")])
    assert rep.inputs[0].status == "unsupported"
    assert rep.verdict == "inconclusive"


def test_pipeline_documents_and_email(settings: Settings, samples: Path) -> None:
    for name in ("fake_offer_letter.pdf", "fake_offer_letter.docx"):
        rep = run_pipeline(settings, None, [(name, (samples / name).read_bytes())])
        assert rep.category.primary == "recruitment.training_fee", name
        assert rep.verdict in ("high", "critical")
    rep = run_pipeline(settings, None, [("m.eml", (samples / "phishing_email.eml").read_bytes())])
    titles = {f.title for f in rep.findings}
    assert "DMARC check fail" in titles and "Link text hides a different domain" in titles
    assert "Reply-To differs from sender" in titles


def test_archive_bomb_is_rejected(settings: Settings) -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("bomb.txt", b"0" * 30_000_000)  # ~1000:1 ratio
    rep = run_pipeline(settings, None, [("b.zip", buf.getvalue())])
    assert rep.inputs[0].status == "unreadable"
    assert any("archive limits exceeded" in lim for lim in rep.limitations)


def test_archive_members_analyzed_and_risky_flagged(settings: Settings, samples: Path) -> None:
    rep = run_pipeline(settings, None, [("e.zip", (samples / "evidence_bundle.zip").read_bytes())])
    assert any(i.parent_id == "in-1" for i in rep.inputs)
    assert any(f.title == "Archive contains a risky file type" for f in rep.findings)


def test_url_ssrf_blocked_in_pipeline(tmp_path: Path) -> None:
    s = Settings(network_lookups=True, feeds_enabled=False, feeds_dir=tmp_path)
    rep = run_pipeline(s, "http://169.254.169.254/latest/meta-data/", [])
    assert any("SSRF protection" in lim for lim in rep.limitations)
    assert not rep.external_transmissions  # nothing was fetched


def test_blocklist_floor(settings: Settings) -> None:
    rep = run_pipeline(
        settings,
        "http://totally-normal-shop.example/",
        [],
        blocklist=[{"type": "domain", "value": "totally-normal-shop.example"}],
    )
    assert rep.risk_score is not None and rep.risk_score >= 80
    assert rep.external_evidence_strength == "strong"


def test_multi_file_correlation(settings: Settings) -> None:
    files = [
        ("a.txt", b"Pay the fee to hrdesk.jobs@ybl now"),
        ("b.txt", b"Send the deposit to hrdesk.jobs@ybl today"),
    ]
    rep = run_pipeline(settings, None, files)
    assert any(f.title.startswith("Same upi") for f in rep.findings)
