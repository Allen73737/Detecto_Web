"""Content-type recognition from magic bytes. File extensions are only a secondary hint."""

import io
import re
import zipfile
from dataclasses import dataclass


@dataclass(frozen=True)
class Sniffed:
    type: str  # canonical type id
    mime: str
    supported: bool


_SIGNATURES: list[tuple[bytes, int, str, str]] = [
    (b"\x89PNG\r\n\x1a\n", 0, "png", "image/png"),
    (b"\xff\xd8\xff", 0, "jpeg", "image/jpeg"),
    (b"GIF87a", 0, "gif", "image/gif"),
    (b"GIF89a", 0, "gif", "image/gif"),
    (b"BM", 0, "bmp", "image/bmp"),
    (b"II*\x00", 0, "tiff", "image/tiff"),
    (b"MM\x00*", 0, "tiff", "image/tiff"),
    (b"%PDF-", 0, "pdf", "application/pdf"),
    (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", 0, "ole2", "application/x-ole-storage"),
    (b"MZ", 0, "exe", "application/x-msdownload"),
    (b"\x7fELF", 0, "elf", "application/x-elf"),
    (b"Rar!\x1a\x07", 0, "rar", "application/vnd.rar"),
    (b"7z\xbc\xaf\x27\x1c", 0, "7z", "application/x-7z-compressed"),
    (b"\x1f\x8b", 0, "gzip", "application/gzip"),
]

SUPPORTED_TYPES = {
    "png",
    "jpeg",
    "gif",
    "bmp",
    "tiff",
    "webp",
    "pdf",
    "docx",
    "docm",
    "zip",
    "eml",
    "text",
    "html",
}
IMAGE_TYPES = {"png", "jpeg", "gif", "bmp", "tiff", "webp"}

_EML_HEADER = re.compile(
    rb"^(Received|From|To|Subject|Date|Return-Path|Message-ID|MIME-Version|Delivered-To|"
    rb"Authentication-Results|DKIM-Signature|X-[A-Za-z-]+):",
    re.MULTILINE | re.IGNORECASE,
)


def _zip_kind(data: bytes) -> str:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            names = set(zf.namelist()[:2000])
    except (zipfile.BadZipFile, OSError, ValueError):
        return "corrupt_zip"
    if "[Content_Types].xml" in names:
        if any(n.startswith("word/") for n in names):
            return "docm" if "word/vbaProject.bin" in names else "docx"
        if any(n.startswith("xl/") for n in names):
            return "xlsx"
        if any(n.startswith("ppt/") for n in names):
            return "pptx"
        return "ooxml"
    return "zip"


def _is_text(data: bytes) -> bool:
    sample = data[:8192]
    if b"\x00" in sample:
        return False
    try:
        sample.decode("utf-8")
        return True
    except UnicodeDecodeError as exc:
        # Allow a multi-byte char cut at the sample boundary
        return exc.start >= len(sample) - 3


def sniff(data: bytes) -> Sniffed:
    if not data:
        return Sniffed("empty", "application/octet-stream", False)
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return Sniffed("webp", "image/webp", True)
    if data[:4] == b"PK\x03\x04" or data[:4] == b"PK\x05\x06":
        kind = _zip_kind(data)
        mime = {
            "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "docm": "application/vnd.ms-word.document.macroEnabled.12",
            "zip": "application/zip",
        }.get(kind, "application/zip")
        return Sniffed(kind, mime, kind in SUPPORTED_TYPES)
    for sig, offset, kind, mime in _SIGNATURES:
        if data[offset : offset + len(sig)] == sig:
            return Sniffed(kind, mime, kind in SUPPORTED_TYPES)
    if _is_text(data):
        head = data[:4096]
        if len(_EML_HEADER.findall(head)) >= 3:
            return Sniffed("eml", "message/rfc822", True)
        if re.search(rb"<(!doctype html|html|head|body)[\s>]", head, re.IGNORECASE):
            return Sniffed("html", "text/html", True)
        return Sniffed("text", "text/plain", True)
    return Sniffed("unknown", "application/octet-stream", False)
