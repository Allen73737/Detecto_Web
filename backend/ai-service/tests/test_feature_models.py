"""Specialised models: loading, when each one is (not) used, and safety of the released bundle."""

import hashlib
import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import joblib
import pytest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

from app.core.config import Settings
from app.core.context import AnalysisContext
from app.modules import feature_models as fm
from app.modules.email_analyzer import analyze_email
from app.modules.text import _job_model, _scam_type
from app.modules.url import _link_model
from app.modules.url_features import url_features

REAL = Path(__file__).resolve().parents[1] / "models" / "feature_models" / "meta.json"


def _pipe(good: list[str], bad: list[str], **kw: Any) -> Any:
    return make_pipeline(TfidfVectorizer(**kw), LogisticRegression(C=50)).fit(
        good * 3 + bad * 3, [0] * 3 * len(good) + [1] * 3 * len(bad)
    )


@pytest.fixture
def tiny(settings: Settings, tmp_path: Path) -> Iterator[Settings]:
    """Very small stand-ins for the released models."""
    folder = tmp_path / "feature_models"
    folder.mkdir()
    chars = _pipe(
        ["example.org/about", "shop.example.net/cart", "news.example.com/story"],
        ["secure-verify-login.xyz/kyc", "account-update-login.top/otp"],
        analyzer="char",
        ngram_range=(2, 4),
    )
    types = make_pipeline(TfidfVectorizer(), LogisticRegression(C=50)).fit(
        ["your parcel is held pay customs", "upi pin to receive refund"] * 4,
        ["other.delivery", "financial.upi"] * 4,
    )
    models = {
        "url": {"chars": chars},
        "email": _pipe(["minutes of the meeting attached"], ["verify your mailbox password now"]),
        "jobs": _pipe(["engineer role with team"], ["earn weekly from home no experience"]),
        "scam_type": types,
    }
    metas = {}
    for name, model in models.items():
        path = folder / f"{name}.joblib"
        joblib.dump(model, path)
        metas[name] = {
            "version": f"{name}-test",
            "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
            "calibration": {"a": 1.0, "b": 0.0},
            "warn_at": 0.6,
        }
    (folder / "meta.json").write_text(json.dumps({"models": metas}), encoding="utf-8")
    settings.models_dir = tmp_path
    fm.reset_cache()
    yield settings
    fm.reset_cache()


def test_features_hide_what_would_give_the_answer_away() -> None:
    assert fm.url_text("https://www.Example.com/A/") == fm.url_text("http://example.com/a")
    assert len(fm.url_vector("http://1.2.3.4/x")) == len(fm.url_vector("not a link ::::"))
    mail = fm.email_text("Hi", "Write to bob@corp.com or see https://corp.com/x?id=99 by 2014")
    assert "corp" not in mail and "2014" not in mail and "weblink" in mail
    # Text masked by Detecto gives the same features as the original digits did in training.
    assert fm.email_text("", "call 9876543210") == fm.email_text("", "call ••••••••10")


def test_tampered_model_is_refused_but_others_still_load(tiny: Settings) -> None:
    with (tiny.models_dir / "feature_models" / "url.joblib").open("ab") as f:
        f.write(b"x")
    assert set(fm.load_feature_models(tiny.models_dir)) == {"email", "jobs", "scam_type"}


def test_link_model_warns_and_never_judges_official_domains(tiny: Settings) -> None:
    ctx = AnalysisContext(settings=tiny)
    out = _link_model(ctx, url_features("http://secure-verify-login.xyz/kyc"), "in-1", "url")
    assert out["probability"] >= 0.6
    assert [s.kind for s in ctx.signals] == ["model_inference"]
    for url in ("https://www.hdfcbank.com/login", "https://eportal.incometax.gov.in/login"):
        quiet = AnalysisContext(settings=tiny)
        assert "skipped" in _link_model(quiet, url_features(url), "in-1", "url")
        assert not quiet.signals


def test_scam_type_gives_category_votes(tiny: Settings) -> None:
    ctx = AnalysisContext(settings=tiny)
    votes = _scam_type(ctx, "in-1", "enter upi pin to receive the refund")
    assert max(votes, key=lambda k: votes[k]) == "financial.upi"


def test_email_model_reads_wording(tiny: Settings) -> None:
    def run(body: str) -> list[str]:
        ctx = AnalysisContext(settings=tiny)
        analyze_email(ctx, "in-1", {"headers": {"Subject": ""}, "body": body})
        return [s.group for s in ctx.signals if s.module == "email.model"]

    assert run("verify your mailbox password now " * 4) == ["email.model:in-1"]
    assert run("minutes of the meeting attached " * 4) == []
    assert run("verify your password") == []  # too short to judge


def test_job_model_only_for_full_job_texts(tiny: Settings) -> None:
    advert = "earn weekly from home no experience job salary hiring candidate " * 8
    ctx = AnalysisContext(settings=tiny)
    _job_model(ctx, "in-1", advert, "document")
    assert [s.module for s in ctx.signals] == ["text.job_model"]
    for other in ("earn weekly from home no experience", "earn weekly from home " * 30):
        quiet = AnalysisContext(settings=tiny)
        _job_model(quiet, "in-1", other, "text")
        assert not quiet.signals
    assert fm.looks_like_job("Job offer: salary 20,000, joining Monday")
    assert not fm.looks_like_job("Special offer on shoes, 50% off")


def test_everything_works_without_the_bundle(settings: Settings, tmp_path: Path) -> None:
    settings.models_dir = tmp_path
    fm.reset_cache()
    ctx = AnalysisContext(settings=settings)
    assert _link_model(ctx, url_features("http://a.example/x"), "i", "url") == {"available": False}
    assert _scam_type(ctx, "i", "anything") == {"communication.phishing": 0.6}
    fm.reset_cache()


@pytest.mark.skipif(not REAL.exists(), reason="released bundle not installed")
def test_released_models_meet_the_bar(settings: Settings) -> None:
    """The service as a whole must not accuse genuine sites (model 1 alone flagged 39%)."""
    meta = json.loads(REAL.read_text(encoding="utf-8"))["models"]
    settings.models_dir = REAL.parents[1]
    fm.reset_cache()
    listing = REAL.parents[2] / "training" / "eval" / "official_urls.txt"
    urls = [u for u in listing.read_text(encoding="utf-8").splitlines() if u.startswith("http")]
    flagged = []
    for u in urls:
        ctx = AnalysisContext(settings=settings)
        _link_model(ctx, url_features(u), "in-1", "url")
        flagged += [u] * bool(ctx.signals)
    assert len(urls) >= 60 and len(flagged) <= 1, flagged
    assert (
        meta["scam_type"]["unseen"]["model_accuracy"]
        > meta["scam_type"]["unseen"]["rules_accuracy"]
    )
    fm.reset_cache()
    assert set(fm.load_feature_models(REAL.parents[1])) == set(fm.NAMES)
