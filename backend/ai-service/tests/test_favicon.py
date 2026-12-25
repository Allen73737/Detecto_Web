"""Favicon checks: icon discovery, perceptual hash, hotlinking and look-alike icons."""

import io
from typing import Any

import pytest
from PIL import Image, ImageDraw

from app.core.config import Settings
from app.core.context import AnalysisContext
from app.modules import favicon as fav
from app.modules import url as url_mod
from app.security.safe_fetch import FetchResult


def _icon(size: int, shape: str = "ring", fmt: str = "PNG") -> bytes:
    im = Image.new("RGB", (size, size), "white")
    d = ImageDraw.Draw(im)
    s = size
    if shape == "ring":
        d.ellipse((s * 0.1, s * 0.1, s * 0.9, s * 0.9), outline="navy", width=max(2, s // 8))
        d.rectangle((s * 0.4, s * 0.2, s * 0.6, s * 0.8), fill="navy")
    else:
        d.polygon([(0, s), (s / 2, 0), (s, s)], fill="darkred")
        d.rectangle((0, 0, s * 0.3, s * 0.3), fill="black")
    buf = io.BytesIO()
    im.save(buf, format=fmt)
    return buf.getvalue()


def test_icon_url_discovery() -> None:
    page = "https://evil.test/login/index.html"
    assert fav.icon_url('<link rel="shortcut icon" href="/img/i.png">', page) == (
        "https://evil.test/img/i.png"
    )
    assert fav.icon_url("<LINK HREF='a.ico' REL='icon'>", page) == "https://evil.test/login/a.ico"
    assert (
        fav.icon_url('<link rel="icon" href="https://www.sbi.co.in/fav.ico">', page)
        == "https://www.sbi.co.in/fav.ico"
    )
    assert fav.icon_url('<link rel="icon" href="data:image/png;base64,AAA">', page) == (
        "https://evil.test/favicon.ico"
    )
    assert fav.icon_url("<p>no icon</p>", page) == "https://evil.test/favicon.ico"


def test_dhash_is_stable_across_sizes_and_formats_but_separates_icons() -> None:
    a = fav.dhash(_icon(64))
    b = fav.dhash(_icon(32, fmt="ICO"))
    c = fav.dhash(_icon(64, shape="other"))
    assert a is not None and b is not None and c is not None
    assert bin(a ^ b).count("1") <= fav.MATCH_DISTANCE
    assert bin(a ^ c).count("1") > fav.MATCH_DISTANCE
    assert fav.dhash(b"<svg xmlns='http://www.w3.org/2000/svg'/>") is None
    assert fav.dhash(b"not an image") is None
    blank = io.BytesIO()
    Image.new("RGB", (32, 32), "white").save(blank, format="PNG")
    assert fav.dhash(blank.getvalue()) is None  # no identity in a blank icon


def test_reference_file_is_loaded_and_brands_are_distinguishable() -> None:
    refs = fav.references()
    assert len(refs) >= 10
    hashes = [(b, h) for b, hs in refs.items() for h in hs]
    closest = min(
        bin(h1 ^ h2).count("1")
        for i, (b1, h1) in enumerate(hashes)
        for b2, h2 in hashes[i + 1 :]
        if b1 != b2
    )
    assert closest > fav.MATCH_DISTANCE  # no two brands can be confused


def _ctx(settings: Settings) -> AnalysisContext:
    return AnalysisContext(settings=settings)


def test_hotlinked_brand_icon_is_flagged(settings: Settings) -> None:
    ctx = _ctx(settings)
    body = b'<html><link rel="icon" href="https://www.hdfcbank.com/favicon.ico">login</html>'
    out = url_mod._favicon_checks(ctx, body, "https://hdfc-netbanking-verify.test/", "in-1", "url")
    assert out["hotlinkedBrand"] == "hdfc"
    sig = next(s for s in ctx.signals if s.group.startswith("url.favicon_hotlink"))
    assert sig.severity == "high"


def test_copied_icon_matches_brand_but_official_site_is_not_flagged(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ref = fav.dhash(_icon(64))
    assert ref is not None
    monkeypatch.setattr(fav, "references", lambda: {"paypal": [ref]})
    fetched: list[str] = []

    def fake_fetch(url: str, **_kw: Any) -> FetchResult:
        fetched.append(url)
        return FetchResult(url, url, 200, "image/x-icon", _icon(32, fmt="ICO"), False)

    monkeypatch.setattr(url_mod, "safe_fetch", fake_fetch)
    ctx = _ctx(settings)
    out = url_mod._favicon_checks(
        ctx, b"<html></html>", "https://paypa1-secure.test/x", "in-1", "url"
    )
    assert out["matchedBrand"] == "paypal"
    assert fetched == ["https://paypa1-secure.test/favicon.ico"]  # same site only
    assert any(s.group.startswith("url.favicon_match") for s in ctx.signals)

    official = _ctx(settings)
    res = url_mod._favicon_checks(
        official, b"<html></html>", "https://www.paypal.com/", "in-1", "url"
    )
    assert res == {"skipped": "page is on an official brand domain"}
    assert not official.signals


def test_third_party_icon_hosts_are_never_fetched(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    def boom(*_a: Any, **_kw: Any) -> FetchResult:
        raise AssertionError("must not fetch third-party icon")

    monkeypatch.setattr(url_mod, "safe_fetch", boom)
    ctx = _ctx(settings)
    body = b'<link rel="icon" href="https://cdn.other.test/i.png">'
    out = url_mod._favicon_checks(ctx, body, "https://shop.test/", "in-1", "url")
    assert out == {"iconUrl": "https://cdn.other.test/i.png"}
    assert not ctx.signals


def test_logo_hotlinked_from_brand_is_flagged(settings: Settings) -> None:
    ctx = _ctx(settings)
    body = (
        b'<img class="logo" src="https://www.onlinesbi.sbi/images/logo.png"><input type=password>'
    )
    out = url_mod._logo_checks(ctx, body, "https://sbi-kyc-verify.test/", "in-1", "url", True)
    assert out["hotlinkedBrand"] == "sbi"
    assert any(s.group.startswith("url.logo_hotlink") for s in ctx.signals)


def test_logo_named_after_brand_counts_only_on_password_pages(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(fav, "references", lambda: {})
    body = b'<img src="/assets/hdfc-logo.png" alt="Bank">'
    login = _ctx(settings)
    out = url_mod._logo_checks(login, body, "https://secure-login.test/", "in-1", "url", True)
    assert out["namedBrands"] == ["hdfc"]
    plain = _ctx(settings)
    url_mod._logo_checks(plain, body, "https://blog.test/", "in-1", "url", False)
    assert not plain.signals  # a blog post about HDFC is not impersonation


def test_same_site_logo_copying_brand_icon_is_matched(
    settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    ref = fav.dhash(_icon(64))
    assert ref is not None
    monkeypatch.setattr(fav, "references", lambda: {"paypal": [ref]})
    fetched: list[str] = []

    def fake_fetch(url: str, **_kw: Any) -> FetchResult:
        fetched.append(url)
        return FetchResult(url, url, 200, "image/png", _icon(48), False)

    monkeypatch.setattr(url_mod, "safe_fetch", fake_fetch)
    ctx = _ctx(settings)
    body = (
        b'<img id="logo" src="/img/top.png"><img class="logo" src="https://cdn.other.test/l.png">'
    )
    out = url_mod._logo_checks(ctx, body, "https://pay-secure.test/a", "in-1", "url", False)
    assert out["matchedBrand"] == "paypal"
    assert fetched == ["https://pay-secure.test/img/top.png"]  # third-party host never contacted
