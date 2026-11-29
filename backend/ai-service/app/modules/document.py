"""Document analyzer signals (PDF / DOCX). Active content is flagged, never executed."""

from typing import Any

from app.core.context import AnalysisContext, Signal

MARKER_TEXT = {
    "javascript": ("PDF contains JavaScript", 0.35, "high"),
    "launch_action": ("PDF can launch external programs", 0.5, "critical"),
    "open_action": ("PDF runs an action when opened", 0.12, "low"),
    "embedded_file": ("PDF embeds another file", 0.25, "medium"),
    "xfa_form": ("PDF uses XFA forms", 0.1, "low"),
    "submit_form": ("PDF form submits data to the internet", 0.2, "medium"),
    "rich_media": ("PDF contains rich media (Flash/3D)", 0.15, "low"),
}


def _yara_signals(
    ctx: AnalysisContext, input_id: str, yara: dict[str, Any] | None, modality: str
) -> None:
    if not yara:
        return
    if not yara.get("available"):
        ctx.limit("YARA is not installed; static signature scanning of files was skipped.")
        return
    for m in yara.get("matches", []):
        ctx.add_signal(
            Signal(
                module="document.yara",
                kind="rule_match",
                group=f"yara:{m['rule']}",
                title=f"YARA rule matched: {m['rule']}",
                reason=m["description"] or m["rule"],
                source="Detecto YARA rules",
                strength=0.35 if m["severity"] == "high" else 0.2,
                confidence=0.8,
                severity=m["severity"],
                modality=modality,
                input_id=input_id,
                categories={"other.malware": 1.0},
            )
        )


def analyze_pdf(ctx: AnalysisContext, input_id: str, ex: dict[str, Any]) -> None:
    ctx.output(
        "document.pdf",
        input_id,
        {k: ex.get(k) for k in ("pages", "metadata", "markers", "truncated_pages")},
    )
    for marker in ex.get("markers", []):
        if marker in MARKER_TEXT:
            title, strength, sev = MARKER_TEXT[marker]
            ctx.add_signal(
                Signal(
                    module="document.pdf",
                    kind="rule_match",
                    group=f"pdf:{marker}",
                    title=title,
                    reason="Detected by static inspection of the PDF structure; the content was not "
                    "executed.",
                    source="Detecto document analyzer",
                    strength=strength,
                    confidence=0.85,
                    severity=sev,
                    modality="document",
                    input_id=input_id,
                    categories={"other.malware": 1.0} if strength >= 0.3 else {},
                )
            )
    _yara_signals(ctx, input_id, ex.get("yara"), "document")
    if ex.get("truncated_pages"):
        ctx.limit(f"Only the first {ctx.settings.max_pdf_pages} pages of {input_id} were read.")
    meta = ex.get("metadata") or {}
    producer = (meta.get("Producer", "") + " " + meta.get("Creator", "")).lower()
    if any(k in producer for k in ("ilovepdf", "smallpdf", "sejda", "pdfescape", "canva")):
        ctx.output("document.pdf.editor", input_id, producer.strip())


def analyze_docx(ctx: AnalysisContext, input_id: str, ex: dict[str, Any]) -> None:
    ctx.output(
        "document.docx",
        input_id,
        {
            "flags": ex.get("flags"),
            "metadata": ex.get("metadata"),
            "links": len(ex.get("links") or []),
        },
    )
    flags = set(ex.get("flags") or [])
    if "macros" in flags:
        ctx.add_signal(
            Signal(
                module="document.docx",
                kind="rule_match",
                group="docx:macros",
                title="Document contains macros",
                reason="Macro-enabled documents can run code if you click 'Enable content'. Detecto "
                "flagged the macro project without running it.",
                source="Detecto document analyzer",
                strength=0.45,
                confidence=0.9,
                severity="high",
                modality="document",
                input_id=input_id,
                categories={"other.malware": 1.0},
            )
        )
    if "remote_template" in flags:
        ctx.add_signal(
            Signal(
                module="document.docx",
                kind="rule_match",
                group="docx:template",
                title="Document loads a remote template",
                reason="Remote templates are used to fetch malicious macros after opening.",
                source="Detecto document analyzer",
                strength=0.45,
                confidence=0.85,
                severity="high",
                modality="document",
                input_id=input_id,
                categories={"other.malware": 1.0},
            )
        )
    if "embedded_objects" in flags:
        ctx.add_signal(
            Signal(
                module="document.docx",
                kind="rule_match",
                group="docx:embedded",
                title="Document contains embedded objects",
                reason="Embedded OLE objects can carry executables. Do not double-click them.",
                source="Detecto document analyzer",
                strength=0.15,
                confidence=0.8,
                severity="low",
                modality="document",
                input_id=input_id,
            )
        )
    _yara_signals(ctx, input_id, ex.get("yara"), "document")
