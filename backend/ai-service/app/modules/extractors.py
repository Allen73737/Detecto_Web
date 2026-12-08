"""Content extractors. These run INSIDE the isolated parse worker (see security/safe_parse.py),
receive raw bytes, and return plain dicts. Nothing here executes or renders active content.
"""

import email
import email.policy
import html as html_lib
import io
import re
import zipfile
from email.message import EmailMessage
from functools import lru_cache
from pathlib import Path
from typing import Any, cast
from xml.etree import ElementTree as ET  # noqa: S405 - only on zip-internal XML, size-capped

from app.recognition.sniff import IMAGE_TYPES, sniff

YARA_DIR = Path(__file__).parent / "yara_rules"
MAX_CHILD_BYTES = 5 * 1024 * 1024


@lru_cache(maxsize=1)
def _yara_rules() -> Any:
    try:
        import yara
    except ImportError:
        return None
    files = {p.stem: str(p) for p in YARA_DIR.glob("*.yar")}
    return yara.compile(filepaths=files) if files else None


def yara_scan(data: bytes) -> dict[str, Any]:
    rules = _yara_rules()
    if rules is None:
        return {"available": False, "matches": []}
    matches = rules.match(data=data, timeout=10)
    return {
        "available": True,
        "matches": [
            {
                "rule": m.rule,
                "description": m.meta.get("description", ""),
                "severity": m.meta.get("severity", "medium"),
            }
            for m in matches
        ],
    }


# ---------------------------------------------------------------------------- images


def extract_image(data: bytes, max_pixels: int) -> dict[str, Any]:
    from concurrent.futures import ThreadPoolExecutor

    import cv2
    import numpy as np
    from PIL import ExifTags, Image, UnidentifiedImageError

    Image.MAX_IMAGE_PIXELS = max_pixels
    out: dict[str, Any] = {"ok": False}
    try:
        with Image.open(io.BytesIO(data)) as im:
            im.load()
            out["width"], out["height"] = im.size
            out["format"] = im.format
            exif = im.getexif()
            tags = {ExifTags.TAGS.get(k, str(k)): str(v)[:100] for k, v in exif.items()}
            out["exif"] = {
                k: tags[k] for k in ("Software", "Make", "Model", "DateTime") if k in tags
            }
            rgb = im.convert("RGB")
            arr = cv2.cvtColor(np.asarray(rgb), cv2.COLOR_RGB2BGR)
    except (Image.DecompressionBombError, UnidentifiedImageError, OSError, ValueError) as exc:
        out["error"] = f"image could not be decoded ({type(exc).__name__})"
        return out
    from app.modules.ocr import ocr

    out["ok"] = True
    # ONNX Runtime and OpenCV release the GIL, so OCR and QR detection overlap cleanly.
    with ThreadPoolExecutor(max_workers=2) as pool:
        ocr_fut = pool.submit(ocr, arr)
        qr_fut = pool.submit(decode_qr, arr)
        out["ocr"] = ocr_fut.result()
        out["qr"] = qr_fut.result()
    return out


def decode_qr(arr: Any) -> list[str]:
    import cv2

    detector = cv2.QRCodeDetector()
    payloads: list[str] = []
    h, w = arr.shape[:2]
    max_dim = max(h, w)
    primary = (
        cv2.resize(
            arr,
            (max(1, int(w * 1400 / max_dim)), max(1, int(h * 1400 / max_dim))),
            interpolation=cv2.INTER_AREA,
        )
        if max_dim > 1600
        else arr
    )
    fallback = cv2.resize(arr, None, fx=2, fy=2) if max_dim < 800 else None
    for img in (primary, fallback):
        if img is None:
            continue
        try:
            ok, decoded, _pts, _ = detector.detectAndDecodeMulti(img)
        except cv2.error:
            ok, decoded = False, ()
        if ok:
            payloads.extend(d for d in decoded if d and d not in payloads)
        if payloads:
            break
        try:
            single, _pts, _ = detector.detectAndDecode(img)
            if single and single not in payloads:
                payloads.append(single)
        except cv2.error:
            pass
        if payloads:
            break
    return payloads


# ---------------------------------------------------------------------------- PDF

_PDF_MARKERS = {
    "/JavaScript": "javascript",
    "/JS": "javascript",
    "/OpenAction": "open_action",
    "/Launch": "launch_action",
    "/EmbeddedFile": "embedded_file",
    "/AcroForm": "form",
    "/XFA": "xfa_form",
    "/RichMedia": "rich_media",
    "/SubmitForm": "submit_form",
}


# OCR time grows with pixel count; ~2 MP keeps one rendered A4 page (150 DPI) inside the parse
# timeout on a slow 2-core CPU.
RENDER_MAX_PIXELS = 2_000_000


def render_pdf_pages(data: bytes, pages: int, max_pixels: int) -> list[dict[str, Any]]:
    """Rasterise the first few pages of an image-only (scanned) PDF and OCR them.

    Uses pypdfium2 (Apache-2.0/BSD) when installed. Each page is rendered at up to 150 DPI but
    never above ``RENDER_MAX_PIXELS`` (or ``max_pixels``); nothing in the PDF is executed. Returns an empty list if the
    renderer is unavailable or the document cannot be opened.
    """
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return []
    results: list[dict[str, Any]] = []
    try:
        doc = pdfium.PdfDocument(data)
    except Exception:  # noqa: BLE001 - malformed or encrypted documents
        return []
    try:
        for i in range(min(pages, len(doc))):
            res = _render_one(doc, i, max_pixels)
            if res is not None:
                results.append(res)
    finally:
        doc.close()
    return results


def _render_one(doc: Any, index: int, max_pixels: int) -> dict[str, Any] | None:
    try:
        w, h = doc[index].get_size()  # PDF points (1/72 inch)
        budget = min(max_pixels, RENDER_MAX_PIXELS)
        scale = min(150 / 72, (budget / max(w * h, 1.0)) ** 0.5)
        pil = doc[index].render(scale=max(scale, 0.5)).to_pil()
        buf = io.BytesIO()
        pil.convert("RGB").save(buf, format="PNG")
        res = extract_image(buf.getvalue(), max_pixels)
    except Exception:  # noqa: BLE001 - skip pages PDFium cannot render
        return None
    if not res.get("ok"):
        return None
    res["source"] = f"rendered page {index + 1}"
    return res


def render_pdf_page(data: bytes, index: int, max_pixels: int) -> dict[str, Any] | None:
    """Rasterise and OCR one page (0-based) of a scanned PDF, in OCR-summary form.

    Called once per extra page, each in its own isolated, time-limited parse, so a slow page
    cannot consume the whole document's budget. Returns None if the page cannot be read.
    """
    try:
        import pypdfium2 as pdfium
    except ImportError:
        return None
    try:
        doc = pdfium.PdfDocument(data)
    except Exception:  # noqa: BLE001 - malformed or encrypted documents
        return None
    try:
        if index >= len(doc):
            return None
        res = _render_one(doc, index, max_pixels)
    finally:
        doc.close()
    return ocr_summary(res) if res is not None else None


def ocr_summary(r: dict[str, Any]) -> dict[str, Any]:
    return {
        "text": r["ocr"]["text"],
        "meanConfidence": r["ocr"]["meanConfidence"],
        "engine": r["ocr"]["engine"],
        "qr": r["qr"],
        "source": r.get("source", "embedded image"),
    }


def extract_pdf(data: bytes, max_pages: int, max_pixels: int, ocr_pages: int = 3) -> dict[str, Any]:
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError

    out: dict[str, Any] = {"ok": False, "links": [], "markers": [], "metadata": {}}
    out["markers"] = sorted({v for k, v in _PDF_MARKERS.items() if k.encode() in data})
    out["yara"] = yara_scan(data)
    try:
        reader = PdfReader(io.BytesIO(data), strict=False)
        if reader.is_encrypted:
            try:
                if not reader.decrypt(""):
                    out["error"] = "encrypted PDF (password required)"
                    return out
                out["encrypted_no_password"] = True
            except (PdfReadError, NotImplementedError):
                out["error"] = "encrypted PDF (unsupported encryption)"
                return out
        out["pages"] = len(reader.pages)
        meta: Any = reader.metadata or {}
        out["metadata"] = {
            k.strip("/"): str(v)[:200]
            for k, v in meta.items()
            if k in ("/Author", "/Creator", "/Producer", "/Title", "/CreationDate", "/ModDate")
        }
        texts: list[str] = []
        images_ocr: list[dict[str, Any]] = []
        for i, page in enumerate(reader.pages[:max_pages]):
            try:
                texts.append(page.extract_text() or "")
            except Exception:  # noqa: BLE001 - malformed page content streams
                texts.append("")
            for annot in page.get("/Annots") or []:
                try:
                    a = annot.get_object().get("/A") or {}
                    uri = a.get("/URI")
                    if uri:
                        out["links"].append(str(uri)[:2000])
                except Exception:  # noqa: BLE001, S112
                    continue
            if i < ocr_pages and len("".join(texts).strip()) < 40:
                try:
                    for img in list(page.images)[:2]:
                        res = extract_image(img.data, max_pixels)
                        if res.get("ok"):
                            res["source"] = f"embedded image, page {i + 1}"
                            images_ocr.append(res)
                            out["image_ocr_pages"] = i + 1
                except Exception:  # noqa: BLE001, S112
                    continue
        out["text"] = "\n".join(texts)[:200_000]
        out["truncated_pages"] = len(reader.pages) > max_pages
        has_ocr_text = any((r.get("ocr") or {}).get("text", "").strip() for r in images_ocr)
        if len(out["text"].strip()) < 40 and not has_ocr_text:
            rendered = render_pdf_pages(data, min(1, len(reader.pages)), max_pixels)
            out["rendered_pages"] = len(rendered)
            images_ocr.extend(rendered)
        out["image_ocr"] = [ocr_summary(r) for r in images_ocr if r.get("ocr")]
        out["ok"] = True
    except (PdfReadError, ValueError, KeyError, TypeError, OSError) as exc:
        out["error"] = f"PDF could not be parsed ({type(exc).__name__})"
    return out


# ---------------------------------------------------------------------------- ZIP / OOXML


def _zip_bomb_check(
    zf: zipfile.ZipFile, max_members: int, max_total: int, max_ratio: float
) -> str | None:
    infos = zf.infolist()
    if len(infos) > max(max_members, 500):
        return f"too many entries ({len(infos)})"
    total = sum(i.file_size for i in infos)
    if total > max_total:
        return f"declared uncompressed size {total} exceeds limit"
    for i in infos:
        if i.compress_size and i.file_size / max(i.compress_size, 1) > max_ratio:
            return f"compression ratio of '{i.filename[:60]}' exceeds {max_ratio:.0f}:1"
    return None


def _read_capped(zf: zipfile.ZipFile, name: str, cap: int) -> bytes:
    with zf.open(name) as f:
        data = f.read(cap + 1)
    if len(data) > cap:
        raise ValueError("member exceeds size cap")
    return data


def extract_docx(data: bytes, max_total: int, max_ratio: float) -> dict[str, Any]:
    out: dict[str, Any] = {"ok": False, "links": [], "flags": []}
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        out["error"] = "corrupt DOCX"
        return out
    with zf:
        bomb = _zip_bomb_check(zf, 2000, max_total, max_ratio)
        if bomb:
            out["error"] = f"archive limits exceeded: {bomb}"
            return out
        names = zf.namelist()
        if "word/vbaProject.bin" in names:
            out["flags"].append("macros")
            out["yara"] = yara_scan(_read_capped(zf, "word/vbaProject.bin", 20_000_000))
        if any(n.startswith("word/embeddings/") for n in names):
            out["flags"].append("embedded_objects")
        for rel in [n for n in names if n.endswith(".rels")]:
            xml = _read_capped(zf, rel, 2_000_000).decode("utf-8", "replace")
            for m in re.finditer(
                r'<Relationship [^>]*Target="([^"]+)"[^>]*TargetMode="External"', xml
            ):
                target = html_lib.unescape(m.group(1))
                if "attachedTemplate" in m.group(0) or rel.endswith("settings.xml.rels"):
                    out["flags"].append("remote_template")
                if target.lower().startswith(("http", "www")):
                    out["links"].append(target[:2000])
        try:
            doc_xml = _read_capped(zf, "word/document.xml", 30_000_000)
            root = ET.fromstring(doc_xml)  # noqa: S314 - no external entities in stdlib ET
            ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
            paras = []
            for p in root.iter(f"{ns}p"):
                paras.append("".join(t.text or "" for t in p.iter(f"{ns}t")))
            out["text"] = "\n".join(paras)[:200_000]
        except (KeyError, ET.ParseError, ValueError) as exc:
            out["error"] = f"document body unreadable ({type(exc).__name__})"
            return out
        try:
            core = _read_capped(zf, "docProps/core.xml", 1_000_000).decode("utf-8", "replace")
            meta: dict[str, str] = {}
            for tag in ("creator", "lastModifiedBy", "created", "modified", "title"):
                found = re.search(rf"<[^>]*{tag}[^>]*>([^<]*)<", core)
                if found:
                    meta[tag] = found.group(1)[:200]
            out["metadata"] = meta
        except KeyError:
            out["metadata"] = {}
    out["ok"] = True
    return out


def extract_zip(data: bytes, max_members: int, max_total: int, max_ratio: float) -> dict[str, Any]:
    out: dict[str, Any] = {"ok": False, "members": [], "children": []}
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        out["error"] = "corrupt ZIP archive"
        return out
    with zf:
        bomb = _zip_bomb_check(zf, max_members, max_total, max_ratio)
        if bomb:
            out["error"] = f"archive limits exceeded: {bomb}"
            return out
        total = 0
        for info in zf.infolist():
            if info.is_dir():
                continue
            entry: dict[str, Any] = {"name": info.filename[:200], "size": info.file_size}
            if info.flag_bits & 0x1:
                entry["status"] = "encrypted"
            elif len(out["children"]) >= max_members:
                entry["status"] = "skipped (member limit)"
            else:
                try:
                    blob = _read_capped(zf, info.filename, MAX_CHILD_BYTES)
                    total += len(blob)
                    if total > max_total:
                        out["error"] = "archive limits exceeded: actual uncompressed size"
                        return out
                    kind = sniff(blob)
                    entry["type"] = kind.type
                    if kind.type in ("zip",):
                        entry["status"] = "nested archive not expanded"
                    elif kind.supported:
                        entry["status"] = "analyzed"
                        out["children"].append({"name": info.filename[-120:], "data": blob})
                    else:
                        entry["status"] = "unsupported"
                except (ValueError, zipfile.BadZipFile, RuntimeError, OSError) as exc:
                    entry["status"] = f"unreadable ({type(exc).__name__})"
            ext = info.filename.lower().rsplit(".", 1)[-1] if "." in info.filename else ""
            if ext in DANGEROUS_EXT:
                entry["dangerous_extension"] = ext
            out["members"].append(entry)
    out["ok"] = True
    return out


# ---------------------------------------------------------------------------- EML

DANGEROUS_EXT = {
    "exe",
    "scr",
    "js",
    "jse",
    "vbs",
    "vbe",
    "bat",
    "cmd",
    "com",
    "pif",
    "msi",
    "hta",
    "wsf",
    "ps1",
    "lnk",
    "iso",
    "img",
    "jar",
    "apk",
    "dll",
    "cpl",
    "reg",
    "html",
    "htm",
    "svg",
    "xll",
    "one",
}


def html_to_text(html: str) -> tuple[str, list[dict[str, str]]]:
    links = []
    for m in re.finditer(
        r"<a\b[^>]*href=[\"']([^\"']+)[\"'][^>]*>(.*?)</a>", html, re.IGNORECASE | re.DOTALL
    ):
        anchor = re.sub(r"<[^>]+>", "", m.group(2))
        links.append(
            {
                "href": html_lib.unescape(m.group(1))[:2000],
                "text": html_lib.unescape(anchor).strip()[:200],
            }
        )
    text = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", " ", html)
    text = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</tr>", "\n", text)
    text = html_lib.unescape(re.sub(r"<[^>]+>", " ", text))
    return re.sub(r"[ \t]+", " ", text).strip(), links


def extract_eml(data: bytes) -> dict[str, Any]:
    out: dict[str, Any] = {"ok": False}
    try:
        msg = email.message_from_bytes(data, policy=email.policy.default)
    except Exception as exc:  # noqa: BLE001 - malformed messages raise many types
        out["error"] = f"email could not be parsed ({type(exc).__name__})"
        return out

    def h(name: str) -> str:
        try:
            return str(msg.get(name, "") or "")[:1000]
        except Exception:  # noqa: BLE001
            return ""

    out["headers"] = {
        k: h(k)
        for k in (
            "From",
            "To",
            "Reply-To",
            "Return-Path",
            "Subject",
            "Date",
            "Message-ID",
            "Sender",
        )
    }
    out["authentication_results"] = [
        str(v)[:2000] for v in (msg.get_all("Authentication-Results") or [])
    ][:5]
    out["received_count"] = len(msg.get_all("Received") or [])
    out["has_dkim_signature"] = bool(msg.get_all("DKIM-Signature"))
    plain: list[str] = []
    html_text: list[str] = []
    links: list[dict[str, str]] = []
    attachments: list[dict[str, Any]] = []
    children: list[dict[str, Any]] = []
    for raw_part in msg.walk():
        part = cast(EmailMessage, raw_part)
        if part.is_multipart():
            continue
        disp = part.get_content_disposition()
        ctype = part.get_content_type()
        filename = part.get_filename()
        if disp == "attachment" or filename:
            payload = cast(bytes, part.get_payload(decode=True) or b"")
            kind = sniff(payload)
            name = (filename or "attachment")[:200]
            ext = name.lower().rsplit(".", 1)[-1] if "." in name else ""
            att = {
                "filename": name,
                "declaredType": ctype,
                "detectedType": kind.type,
                "size": len(payload),
                "dangerousExtension": ext in DANGEROUS_EXT,
                "doubleExtension": bool(
                    re.search(r"\.(pdf|docx?|jpe?g|png|txt)\.\w{2,4}$", name.lower())
                ),
            }
            att["yara"] = yara_scan(payload)["matches"] if payload else []
            attachments.append(att)
            if (
                kind.supported
                and kind.type != "eml"
                and len(payload) <= MAX_CHILD_BYTES
                and len(children) < 5
            ):
                children.append({"name": name, "data": payload})
            continue
        try:
            content = part.get_content()
        except (LookupError, ValueError, AssertionError):
            content = cast(bytes, part.get_payload(decode=True) or b"").decode("utf-8", "replace")
        if not isinstance(content, str):
            continue
        if ctype == "text/html":
            t, lk = html_to_text(content)
            html_text.append(t)
            links.extend(lk)
        elif ctype == "text/plain":
            plain.append(content)
    out["body"] = ("\n".join(plain) or "\n".join(html_text))[:200_000]
    out["links"] = links[:100]
    out["attachments"] = attachments
    out["children"] = children
    out["ok"] = True
    return out


def is_image_type(t: str) -> bool:
    return t in IMAGE_TYPES
