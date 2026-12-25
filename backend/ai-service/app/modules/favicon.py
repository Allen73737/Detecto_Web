"""Site-icon (favicon) checks for fake login pages.

Two signals, neither needs a paid service:
1. Hotlinking: the page loads its icon straight from a known brand's official domain while the
   page itself is hosted elsewhere (cloned pages often keep the original <link rel="icon">).
2. Look-alike icon: a 64-bit difference hash (dHash) of the page's own icon is within a small
   Hamming distance of a brand's official icon. Reference hashes live in
   data/favicon_refs.json and are built from the brands' official sites by
   scripts/build_favicon_refs.py.

Only bitmap icons (ICO/PNG/GIF/JPEG/WebP) are decoded; SVG is never rendered. Icons are fetched
only from the same site as the page, through the SSRF guard, capped at 100 KB.
"""

import io
import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

import httpx

from app.modules.url_features import BRANDS
from app.recognition.entities import registered_domain

REFS_PATH = Path(__file__).resolve().parents[2] / "data" / "favicon_refs.json"
MAX_ICON_BYTES = 100_000
MATCH_DISTANCE = 5  # of 64 bits; strict, to keep false matches rare
_LINK = re.compile(r"<link\b[^>]*>", re.IGNORECASE)
_REL_ICON = re.compile(r"""\brel\s*=\s*["']?[^"'>]*\bicon\b""", re.IGNORECASE)
_HREF = re.compile(r"""\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", re.IGNORECASE)


def icon_url(html: str, page_url: str) -> str:
    """The page's declared icon, or /favicon.ico on the page's origin."""
    for tag in _LINK.findall(html[:200_000]):
        if not _REL_ICON.search(tag):
            continue
        m = _HREF.search(tag)
        href = next((g for g in (m.groups() if m else ()) if g), "").strip()
        if href and not href.lower().startswith(("data:", "javascript:")):
            try:
                return str(httpx.URL(page_url).join(href))
            except (httpx.InvalidURL, ValueError):
                continue
    try:
        return str(httpx.URL(page_url).join("/favicon.ico"))
    except (httpx.InvalidURL, ValueError):
        return ""


def official_brand(host: str) -> str | None:
    reg = registered_domain(host)
    return next((b for b, domains in BRANDS.items() if reg in domains), None)


def dhash(data: bytes) -> int | None:
    """64-bit difference hash of a bitmap icon, or None if it is not a usable bitmap."""
    if not data or data.lstrip()[:5].lower() in (b"<?xml", b"<svg "):
        return None
    try:
        from PIL import Image

        with Image.open(io.BytesIO(data)) as im:
            w, h = im.size
            if w * h > 1024 * 1024 or w < 8 or h < 8:
                return None
            im.draft("L", (64, 64))
            gray = im.convert("RGBA")
            bg = Image.new("RGBA", gray.size, (255, 255, 255, 255))
            bg.alpha_composite(gray)
            small = bg.convert("L").resize((9, 8), Image.Resampling.LANCZOS)
            px = list(small.getdata())
    except Exception:  # noqa: BLE001 - any decode failure means "no usable icon"
        return None
    bits = 0
    for row in range(8):
        for col in range(8):
            bits = (bits << 1) | int(px[row * 9 + col] > px[row * 9 + col + 1])
    ones = bin(bits).count("1")
    return bits if 6 <= ones <= 58 else None  # near-blank icons carry no identity


@lru_cache(maxsize=1)
def references() -> dict[str, list[int]]:
    try:
        raw: dict[str, Any] = json.loads(REFS_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {
        brand: [int(h, 16) for h in entry.get("hashes", [])]
        for brand, entry in raw.get("brands", {}).items()
        if brand in BRANDS
    }


def closest_brand(h: int) -> tuple[str, int] | None:
    best: tuple[str, int] | None = None
    for brand, hashes in references().items():
        for ref in hashes:
            d = bin(h ^ ref).count("1")
            if best is None or d < best[1]:
                best = (brand, d)
    return best if best and best[1] <= MATCH_DISTANCE else None


_IMG = re.compile(r"<img\b[^>]*>", re.IGNORECASE)
_SRC = re.compile(r"""\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", re.IGNORECASE)
_ALT = re.compile(r"""\balt\s*=\s*(?:"([^"]*)"|'([^']*)')""", re.IGNORECASE)
_LOGOISH = re.compile(r"logo|brand|header-?img", re.IGNORECASE)
BITMAP_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico")


def logo_images(html: str, page_url: str, limit: int = 6) -> list[tuple[str, str]]:
    """Images that look like a logo (by file name, alt text or tag attributes): (url, alt)."""
    found: list[tuple[str, str]] = []
    for tag in _IMG.findall(html[:500_000]):
        m = _SRC.search(tag)
        src = next((g for g in (m.groups() if m else ()) if g), "").strip()
        if not src or src.lower().startswith(("data:", "javascript:")):
            continue
        a = _ALT.search(tag)
        alt = next((g for g in (a.groups() if a else ()) if g), "").strip()[:120]
        if not (_LOGOISH.search(tag) or any(b in (src + " " + alt).lower() for b in BRANDS)):
            continue
        try:
            found.append((str(httpx.URL(page_url).join(src)), alt))
        except (httpx.InvalidURL, ValueError):
            continue
        if len(found) >= limit:
            break
    return found


def brands_named(text: str) -> list[str]:
    """Brands whose name appears as a word in a file name or alt text ("sbi-logo.png")."""
    low = re.sub(r"[^a-z0-9]+", " ", text.lower())
    return [b for b in BRANDS if re.search(rf"\b{b}\b", low)]
