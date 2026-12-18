"""Calibrated fraud model: loading, safety checks, when a probability is (not) given, explanations."""

import hashlib
import json
from pathlib import Path

import joblib
import pytest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

from app.core.config import Settings
from app.modules import fraud_model as fm
from app.pipeline import run_pipeline

FRAUD = [
    "Your KYC is pending, share the OTP now or your account will be blocked today",
    "Congratulations you won 25 lakh in the lucky draw, pay processing fee to claim",
    "Pay registration fee of Rs 999 to confirm your work from home job",
    "Your electricity will be disconnected tonight, call this number and pay now",
    "Click the link and enter your UPI PIN to receive the refund amount",
    "Dear customer your SBI account is suspended, verify PAN at this link",
]
HONEST = [
    "Are we still meeting for lunch tomorrow at the usual place",
    "Big Diwali sale on shirts and jeans this weekend at our store",
    "Your order has been delivered, thank you for shopping with us",
    "Happy birthday, have a lovely day with your family",
    "Recharge with 299 to get 2GB per day and unlimited calls for 28 days",
    "The meeting is moved to four pm, please update your calendar",
]


@pytest.fixture
def models_dir(tmp_path: Path) -> Path:
    pipe = make_pipeline(TfidfVectorizer(), LogisticRegression(C=10)).fit(
        FRAUD * 3 + HONEST * 3, [1] * 18 + [0] * 18
    )
    art = tmp_path / "fraud_baseline.joblib"
    joblib.dump(pipe, art)
    meta = {
        "version": "fraud-test-1",
        "model": "test pipeline",
        "sha256": hashlib.sha256(art.read_bytes()).hexdigest(),
        "calibration": {"a": 1.0, "b": 0.0},
    }
    (tmp_path / "fraud_baseline_meta.json").write_text(json.dumps(meta), encoding="utf-8")
    fm.reset_cache()
    yield tmp_path
    fm.reset_cache()


def test_model_scores_fraud_above_honest_messages(models_dir: Path) -> None:
    model = fm.load_fraud_model(models_dir)
    assert model is not None and model.version == "fraud-test-1"
    assert model.probability("Share the OTP now or your account will be blocked") > 0.5
    assert model.probability("Are we meeting for lunch tomorrow") < 0.5
    # Platt scaling is applied: p = sigmoid(a * margin + b)
    margin = float(model.margins(["pay the fee to claim the prize"])[0])
    assert model.probability("pay the fee to claim the prize") == pytest.approx(
        1 / (1 + pow(2.718281828, -margin)), rel=1e-4
    )


def test_tampered_model_file_is_refused(models_dir: Path) -> None:
    with (models_dir / "fraud_baseline.joblib").open("ab") as f:
        f.write(b"tampered")
    assert fm.load_fraud_model(models_dir) is None


def _members_bundle(models_dir: Path, cals: list[dict[str, float]]) -> Path:
    """A v5-style bundle: the same joblib twice as two members, files in a sub-folder."""
    bundle = models_dir / "fraud_model"
    (bundle / "m2").mkdir(parents=True)
    src = (models_dir / "fraud_baseline.joblib").read_bytes()
    (bundle / "baseline.joblib").write_bytes(src)
    (bundle / "m2" / "copy.joblib").write_bytes(src)
    sha = hashlib.sha256(src).hexdigest()
    members = [
        {"name": n, "type": "joblib", "file": f, "sha256": sha, "calibration": c}
        for n, f, c in (("baseline", "baseline.joblib", cals[0]), ("m2", "m2/copy.joblib", cals[1]))
    ]
    meta = {
        "version": "fraud-ens-test",
        "model": "two members",
        "kind": "ensemble",
        "calibration": {"a": 1.0, "b": 0.0},
        "members": members,
    }
    (bundle / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return bundle


def test_members_bundle_averages_calibrated_log_odds(models_dir: Path) -> None:
    _members_bundle(models_dir, [{"a": 1.0, "b": 0.0}, {"a": 3.0, "b": 1.0}])
    model = fm.load_fraud_model(models_dir)
    assert model is not None and model.version == "fraud-ens-test"
    text = "share the OTP now or your account will be blocked"
    raw = float(fm._joblib_margins(models_dir / "fraud_baseline.joblib")([text])[0])
    assert float(model.margins([text])[0]) == pytest.approx((raw + 3 * raw + 1) / 2, rel=1e-5)


def test_members_bundle_with_a_tampered_member_is_refused(models_dir: Path) -> None:
    bundle = _members_bundle(models_dir, [{"a": 1.0, "b": 0.0}, {"a": 1.0, "b": 0.0}])
    with (bundle / "m2" / "copy.joblib").open("ab") as f:
        f.write(b"x")
    assert fm.load_fraud_model(models_dir) is None


def test_influential_phrases_point_at_the_fraud_wording(models_dir: Path) -> None:
    model = fm.load_fraud_model(models_dir)
    assert model is not None
    text = "Hello friend, share the OTP now or your account will be blocked today"
    phrases = model.influential_phrases(text)
    assert phrases and all(text[s:e] == ph for ph, _drop, s, e in phrases)
    assert any("otp" in ph.lower() or "blocked" in ph.lower() for ph, *_ in phrases)


def test_script_check_and_document_windows() -> None:
    assert fm.supported_script("Aapka account band ho jayega, OTP bata dijiye")
    assert fm.supported_script("आपका खाता बंद हो जाएगा")
    assert not fm.supported_script("ご注文ありがとうございます。明日お届けします。")
    long = " ".join(f"word{i}" for i in range(2000))
    pieces = fm.windows(long)
    assert len(pieces) == fm.MAX_WINDOWS
    assert pieces[0].startswith("word0 ") and "word1999" not in pieces[0]
    assert fm.windows("short message here") == ["short message here"]


def test_report_gets_a_probability_for_short_messages_only(
    settings: Settings, models_dir: Path
) -> None:
    settings.models_dir = models_dir
    rep = run_pipeline(settings, FRAUD[0], [])
    assert rep.fraud_probability is not None and rep.fraud_probability > 0.5
    assert rep.technical.model_versions["fraud_model"] == "fraud-test-1"
    assert any(e.source.startswith("Detecto fraud model") for e in rep.evidence)
    # The four quantities stay separate: the probability is not the risk score.
    assert rep.risk_score is not None and rep.risk_score != round(rep.fraud_probability * 100)

    honest = run_pipeline(settings, HONEST[0], [])
    assert honest.fraud_probability is not None and honest.fraud_probability < 0.5

    document = " ".join(HONEST * 40)  # far longer than a message
    doc = run_pipeline(settings, None, [("notes.txt", document.encode())])
    assert doc.fraud_probability is None
    assert any("longer than" in lim for lim in doc.limitations)


def test_no_model_means_no_probability(settings: Settings, tmp_path: Path) -> None:
    fm.reset_cache()
    settings.models_dir = tmp_path
    rep = run_pipeline(settings, FRAUD[0], [])
    assert rep.fraud_probability is None
    assert any("fraud model is not installed" in lim for lim in rep.limitations)
    fm.reset_cache()
