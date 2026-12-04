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


def _multi_page_pdf(n: int) -> bytes:
    pages = [Image.new("RGB", (620, 877), "white") for _ in range(n)]
    buf = io.BytesIO()
    pages[0].save(buf, format="PDF", resolution=75, save_all=True, append_images=pages[1:])
    return buf.getvalue()


def _fake_ocr(text: str) -> Any:
    def fake(data: bytes, max_pixels: int) -> dict[str, Any]:
        return {"ok": True, "ocr": {"text": text, "meanConfidence": 0.9, "engine": "t"}, "qr": []}

    return fake


def test_render_pdf_page_reads_a_later_page(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(extractors, "extract_image", _fake_ocr("page text"))
    page = extractors.render_pdf_page(_multi_page_pdf(3), 2, 1_000_000)
    assert page is not None
    assert page["source"] == "rendered page 3"
    assert page["text"] == "page text"
    assert extractors.render_pdf_page(_multi_page_pdf(3), 7, 1_000_000) is None


def test_pipeline_ocrs_extra_scanned_pages_up_to_cap(
    monkeypatch: pytest.MonkeyPatch, settings: Any
) -> None:
    from app.pipeline import run_pipeline

    ocr = _fake_ocr("Pay the registration fee now")

    def rendered_only(data: bytes, max_pixels: int) -> dict[str, Any]:
        # Embedded page images (JPEG) are unreadable here, so only the renderer (PNG) helps.
        return ocr(data, max_pixels) if data.startswith(b"\x89PNG") else {"ok": False}

    monkeypatch.setattr(extractors, "extract_image", rendered_only)
    settings.max_ocr_pages = 3
    rep = run_pipeline(settings, None, [("scan.pdf", _multi_page_pdf(5))])
    assert rep.technical.module_outputs["pdf.ocr_pages:in-1"] == {"read": 3, "total": 5}
    assert any("only the first 3" in lim for lim in rep.limitations)


def test_pipeline_reports_unread_pages_of_image_scanned_pdf(
    monkeypatch: pytest.MonkeyPatch, settings: Any
) -> None:
    from app.pipeline import run_pipeline

    monkeypatch.setattr(extractors, "extract_image", _fake_ocr("Pay the registration fee now"))
    settings.max_ocr_pages = 2
    rep = run_pipeline(settings, None, [("scan.pdf", _multi_page_pdf(4))])
    lims = " ".join(rep.limitations)
    assert "embedded page images were extracted and read with OCR" in lims
    assert "only images on the first 2 were read" in lims


def test_progress_notes_name_pages_not_content(
    monkeypatch: pytest.MonkeyPatch, settings: Any
) -> None:
    from app.pipeline import run_pipeline

    def rendered_only(data: bytes, max_pixels: int) -> dict[str, Any]:
        ok = data.startswith(b"\x89PNG")
        return _fake_ocr("secret 9876543210")(data, max_pixels) if ok else {"ok": False}

    monkeypatch.setattr(extractors, "extract_image", rendered_only)
    settings.max_ocr_pages = 3
    seen: list[tuple[str, float, str | None]] = []
    run_pipeline(
        settings,
        None,
        [("private-name.pdf", _multi_page_pdf(3))],
        progress=lambda stage, p, detail=None: seen.append((stage, p, detail)),
    )
    notes = [d for _s, _p, d in seen if d]
    assert "Opening PDF 1 of 1" in notes
    assert "Reading page 2 of 3 with OCR" in notes
    assert "Reading page 3 of 3 with OCR" in notes
    assert not any("private-name" in n or "9876543210" in n for n in notes)
    ps = [p for _s, p, _d in seen]
    assert ps == sorted(ps)  # progress never goes backwards
