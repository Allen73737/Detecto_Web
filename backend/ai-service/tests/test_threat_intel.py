import json
from pathlib import Path

from app.core.config import Settings
from app.modules import threat_intel as ti
from app.pipeline import run_pipeline


def _seed_feed(directory: Path) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "openphish.txt").write_text(
        "https://login-verify.bad-example.test/account\nhttp://other.bad.test/x\n", encoding="utf-8"
    )
    (directory / "openphish.json").write_text(
        json.dumps({"fetched_at": "2026-11-29T00:00:00+00:00"})
    )


def test_feed_matching_is_local_and_exact(tmp_path: Path) -> None:
    _seed_feed(tmp_path)
    store = ti.FeedStore(tmp_path)
    store.load_cached()
    assert store.available() == ["OpenPhish Community Feed"]
    hits = store.lookup("https://LOGIN-verify.bad-example.test/account")
    assert hits and hits[0].source == "OpenPhish Community Feed" and hits[0].match_type == "url"
    assert store.lookup("https://bad-example.test/") == []  # OpenPhish: no host-level matching


def test_urlhaus_requires_auth_key_and_is_reported(tmp_path: Path) -> None:
    store = ti.FeedStore(tmp_path)
    urlhaus = store.feeds["URLhaus (abuse.ch) recent URLs"]
    assert urlhaus.spec.disabled_reason and "AUTH_KEY" in urlhaus.spec.disabled_reason
    assert any(f["error"] for f in store.status())


def test_feed_listing_sets_strong_external_evidence(tmp_path: Path, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    feeds = tmp_path / "feeds"
    _seed_feed(feeds)
    monkeypatch.setattr(ti, "_store", ti.FeedStore(feeds))
    ti._store.load_cached()  # type: ignore[union-attr]
    s = Settings(network_lookups=False, feeds_enabled=True, feeds_dir=feeds)
    rep = run_pipeline(s, "https://login-verify.bad-example.test/account", [])
    assert rep.external_evidence_strength == "strong"
    assert rep.risk_score is not None and rep.risk_score >= 85
    assert any(e.kind == "verified_external" and "OpenPhish" in e.source for e in rep.evidence)
    assert not rep.external_transmissions  # matched locally, nothing sent out


def test_community_domain_list_is_a_strong_hint_not_proof(tmp_path: Path) -> None:
    store = ti.FeedStore(tmp_path)
    name = "Phishing.Database active domains"
    feed = store.feeds[name]
    lines = ["# comment", "secure-kyc-login.test", "paypal.com", "github.io"]
    lines += [f"d{i}.example" for i in range(5000)]
    store._ingest(feed, "\n".join(lines), "2026-12-13T00:00:00+00:00")
    assert feed.domain_hashes.nbytes < 50_000  # 8 bytes per domain
    for url in ("http://secure-kyc-login.test/a", "https://www.secure-kyc-login.test/"):
        hits = store.lookup(url)
        assert hits and hits[0].source == name and hits[0].community
    assert store.lookup("https://d4999.example/")
    assert store.lookup("https://not-listed.example/") == []
    # A mistake in a community list must not condemn official or shared-hosting domains.
    assert store.lookup("https://www.paypal.com/") == []
    assert store.lookup("https://github.io/") == []
