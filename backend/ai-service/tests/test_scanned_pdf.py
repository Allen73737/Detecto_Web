"""Scanned (image-only) PDFs: first pages are rendered with pypdfium2 and passed to OCR."""

import io
from typing import Any

import pytest
from PIL import Image, ImageDraw

from app.modules import extractors

pytest.importorskip("pypdfium2")


def _image_only_pdf() -> bytes:
    img = Image.new("RGB", (1240, 1754), "white")  # A4 at 150 DPI
    ImageDraw.Draw(img).text((100, 100), "Pay registration fee", fill="black")
    buf = io.BytesIO()
    img.save(buf, format="PDF", resolution=150)
    return buf.getvalue()


def test_render_pdf_pages_rasterises_within_pixel_budget(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[tuple[int, int]] = []

    def fake_extract_image(data: bytes, max_pixels: int) -> dict[str, Any]:
        with Image.open(io.BytesIO(data)) as im:
            seen.append(im.size)
        return {"ok": True, "ocr": {"text": "x", "meanConfidence": 90, "engine": "t"}, "qr": []}

    monkeypatch.setattr(extractors, "extract_image", fake_extract_image)
    budget = 1_000_000
    out = extractors.render_pdf_pages(_image_only_pdf(), 2, budget)
    assert len(out) == 1  # the document has a single page
    assert out[0]["source"] == "rendered page 1"
    w, h = seen[0]
    assert w * h <= budget * 1.02
    assert w > 500  # still large enough to read


def test_render_pdf_pages_rejects_garbage() -> None:
    assert extractors.render_pdf_pages(b"%PDF-1.4 not really a pdf", 2, 1_000_000) == []


def test_extract_pdf_reports_rendered_pages(monkeypatch: pytest.MonkeyPatch) -> None:
    # Hide embedded images so only the renderer can supply OCR text.
    monkeypatch.setattr(
        extractors,
        "render_pdf_pages",
        lambda data, pages, mp: [
            {
                "ok": True,
                "source": "rendered page 1",
                "ocr": {"text": "Pay registration fee", "meanConfidence": 80, "engine": "t"},
                "qr": [],
            }
        ],
    )
    monkeypatch.setattr(extractors, "extract_image", lambda data, mp: {"ok": False})
    res = extractors.extract_pdf(_image_only_pdf(), 10, 4_000_000)
    assert res["ok"]
    assert res["rendered_pages"] == 1
    assert res["image_ocr"][0]["source"] == "rendered page 1"
    assert "registration" in res["image_ocr"][0]["text"]
