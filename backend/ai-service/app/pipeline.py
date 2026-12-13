"""Scan pipeline: recognizing -> extracting -> analyzing -> fusing -> reporting.

The user never selects a content type; everything is recognised from the content itself.
Unsupported or unreadable inputs are reported as such and are never treated as safe.
"""

import re
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from app.core.config import Settings
from app.core.context import AnalysisContext, ProgressFn, Signal
from app.fusion.actions import recommended_actions, template_summary
from app.fusion.engine import fuse
from app.llm.explainer import rephrase
from app.modules import antivirus
from app.modules import extractors as ex
from app.modules.document import analyze_docx, analyze_pdf
from app.modules.email_analyzer import analyze_email
from app.modules.image import analyze_image_content
from app.modules.qr import analyze_qr_payload
from app.modules.text import analyze_text
from app.modules.url import analyze_urls
from app.recognition.entities import extract_entities
from app.recognition.sniff import IMAGE_TYPES, sniff
from app.schemas.report import Report
from app.security.redaction import redact, redact_value
from app.security.safe_parse import ParseCrashed, ParseTimeout, get_runner

KIND_BY_TYPE = {
    **{t: "image" for t in IMAGE_TYPES},
    "pdf": "pdf",
    "docx": "docx",
    "docm": "docx",
    "eml": "email",
    "zip": "archive",
    "text": "file",
    "html": "file",
}
SINGLE_URL = re.compile(
    r"^\s*(?:https?://|hxxps?://|www\.)?[^\s/]+\.[a-z]{2,}(?:/\S*)?\s*$", re.IGNORECASE
)


@dataclass
class Item:
    id: str
    kind: str
    name: str | None = None
    data: bytes | None = None
    text: str = ""
    status: str = "analyzed"
    modalities: list[str] = field(default_factory=list)
    detected_type: str | None = None
    parent_id: str | None = None
    extracted: dict[str, Any] = field(default_factory=dict)
    urls: list[str] = field(default_factory=list)
    qr: list[str] = field(default_factory=list)
    redacted: str | None = None


def _noop(stage: str, p: float, detail: str | None = None) -> None:  # noqa: ARG001
    return None


KIND_LABEL = {
    "image": "image",
    "pdf": "PDF",
    "docx": "Word document",
    "email": "email",
    "archive": "ZIP archive",
    "file": "file",
}


def run_pipeline(
    settings: Settings,
    text: str | None,
    files: list[tuple[str, bytes]],
    blocklist: list[dict[str, str]] | None = None,
    retention_hours: float = 24,
    progress: ProgressFn | None = None,
) -> Report:
    prog: ProgressFn = progress or _noop
    started = time.perf_counter()
    ctx = AnalysisContext(settings=settings, blocklist=blocklist or [], progress=prog)
    items: list[Item] = []

    # ---------------------------------------------------------------- recognizing
    ctx.step("recognizing", 0.05)
    with ctx.timed("recognizing"):
        if text and text.strip():
            if len(text) > settings.max_text_chars:
                ctx.limit(
                    f"Text was longer than {settings.max_text_chars} characters and was "
                    "truncated."
                )
                text = text[: settings.max_text_chars]
            kind = "url" if SINGLE_URL.match(text) and len(text) < 2000 else "text"
            items.append(
                Item(
                    id="in-1",
                    kind=kind,
                    text=text,
                    detected_type="text",
                    modalities=["url"] if kind == "url" else ["text"],
                )
            )
        for name, data in files:
            items.append(_recognize_file(ctx, f"in-{len(items) + 1}", name, data))

    # ---------------------------------------------------------------- extracting
    ctx.step("extracting", 0.2)
    with ctx.timed("extracting"):
        idx = 0
        while idx < len(items):
            batch = [
                (i, items[i])
                for i in range(idx, len(items))
                if items[i].data is not None and items[i].status == "analyzed"
            ]
            idx = len(items)
            if len(batch) == 1:
                pos, item = batch[0]
                what = KIND_LABEL.get(item.kind, "file")
                verb = "Reading text in" if item.kind == "image" else "Opening"
                ctx.note(
                    f"{verb} {what} {pos + 1} of {len(items)}"
                    + (" with OCR" if item.kind == "image" else ""),
                    0.2 + 0.18 * pos / max(1, len(items)),
                )
                children_list = [(item, _extract(ctx, item))]
            elif len(batch) > 1:
                ctx.note(f"Opening {len(batch)} files in parallel", 0.24)
                with ThreadPoolExecutor(max_workers=min(4, len(batch))) as pool:
                    futs = [(item, pool.submit(_extract, ctx, item)) for _pos, item in batch]
                    children_list = [(item, fut.result()) for item, fut in futs]
            else:
                children_list = []
            for item, children in children_list:
                for cname, cdata in children:
                    if item.parent_id:  # depth limit: children of children are not expanded
                        ctx.limit(
                            f"Nested content '{cname[:60]}' inside {item.id} was not "
                            "expanded (depth limit)."
                        )
                        continue
                    child = _recognize_file(ctx, f"in-{len(items) + 1}", cname, cdata)
                    child.parent_id = item.id
                    items.append(child)
        for item in items:
            if item.status in ("analyzed", "partial"):
                item.text = item.text[: settings.max_text_chars * 2]

    # ---------------------------------------------------------------- analyzing
    ctx.step("analyzing", 0.4)
    url_jobs: list[tuple[list[str], str, str]] = []
    with ctx.timed("analyzing"):
        for item in items:
            if item.status not in ("analyzed", "partial"):
                continue
            for e in extract_entities(item.text):
                if e.type == "url":
                    if e.value not in item.urls:
                        item.urls.append(e.value)
                else:
                    ctx.entity(e.type, redact_value(e.type, e.value), item.id)
            red = redact(item.text)
            item.redacted = red.text if item.text else None
            if red.counts:
                ctx.output("redaction", item.id, red.counts)
            if item.urls and "url" not in item.modalities:
                item.modalities.append("url")
            modality = (
                "ocr_text"
                if item.kind == "image"
                else (
                    "document"
                    if item.kind in ("pdf", "docx")
                    else "email"
                    if item.kind == "email"
                    else "text"
                )
            )
            if item.kind != "url" and item.redacted:
                analyze_text(ctx, item.id, item.redacted, modality)
            if item.kind == "image":
                analyze_image_content(ctx, item.id, item.extracted)
            elif item.kind == "pdf":
                analyze_pdf(ctx, item.id, item.extracted)
            elif item.kind == "docx":
                analyze_docx(ctx, item.id, item.extracted)
            elif item.kind == "email":
                analyze_email(ctx, item.id, item.extracted)
            for payload in item.qr:
                analyze_qr_payload(ctx, payload, item.id)
            if item.urls:
                url_jobs.append((item.urls, item.id, "url" if item.kind == "url" else modality))
        n_links = sum(len(u) for u, _i, _m in url_jobs)
        ctx.step(
            "analyzing",
            0.55,
            f"Checking {n_links} link(s)" if n_links else "Checking text and patterns",
        )
        with ThreadPoolExecutor(max_workers=4) as pool:
            for f in [pool.submit(analyze_urls, ctx, u, i, m) for u, i, m in url_jobs]:
                f.result()
        _correlate(ctx, items)

    # ---------------------------------------------------------------- fusing
    ctx.step("fusing", 0.8)
    inputs_meta = [
        {
            "id": i.id,
            "kind": i.kind,
            "status": i.status,
            "detectedModalities": i.modalities,
            "textChars": len(i.text.strip()),
        }
        for i in items
    ]
    with ctx.timed("fusing"):
        fusion = fuse(ctx, inputs_meta)

    # ---------------------------------------------------------------- reporting
    ctx.step("reporting", 0.9)
    with ctx.timed("reporting"):
        scope = _scope_summary(items, ctx)
        template = template_summary(fusion, ctx.limitations, scope)
        summary, summary_source = rephrase(ctx, template, fusion.findings, fusion.verdict)
        now = datetime.now(UTC)
        ctx.timings["total"] = round((time.perf_counter() - started) * 1000, 2)
        ctx.model_versions["fusion"] = fusion.details["version"]
        report = Report.model_validate(
            {
                "id": str(uuid.uuid4()),
                "createdAt": now.isoformat(),
                "expiresAt": (now + timedelta(hours=retention_hours)).isoformat(),
                "inputs": [
                    {
                        "id": i.id,
                        "kind": i.kind,
                        "name": i.name,
                        "detectedModalities": i.modalities,
                        "status": i.status,
                        "detectedType": i.detected_type,
                        "sizeBytes": len(i.data) if i.data is not None else len(i.text),
                        "redactedText": i.redacted,
                        "parentId": i.parent_id,
                    }
                    for i in items
                ],
                "verdict": fusion.verdict,
                "riskScore": fusion.risk_score,
                "modelConfidence": fusion.model_confidence,
                # Highest calibrated probability among the short messages; null when none applied.
                "fraudProbability": round(max(ctx.fraud_probabilities), 3)
                if ctx.fraud_probabilities
                else None,
                "externalEvidenceStrength": fusion.external_evidence_strength,
                "category": fusion.category,
                "executiveSummary": summary,
                "findings": fusion.findings,
                "evidence": [
                    {
                        "id": s.id,
                        "module": s.module,
                        "reason": s.reason,
                        "source": s.source,
                        "timestamp": s.timestamp,
                        "confidence": round(s.confidence, 3),
                        "kind": s.kind,
                        "inputId": s.input_id,
                    }
                    for s in ctx.signals
                ],
                "explanations": {
                    "highlightedSpans": [
                        {
                            "inputId": sp.input_id,
                            "start": sp.start,
                            "end": sp.end,
                            "label": sp.label,
                            "weight": sp.weight,
                        }
                        for sp in ctx.spans
                    ],
                    "featureContributions": ctx.contributions[:40],
                    "modalityContribution": fusion.modality_contribution,
                },
                "technical": {
                    "moduleOutputs": ctx.module_outputs,
                    "modelVersions": ctx.model_versions,
                    "fusionDetails": fusion.details,
                    "timings": ctx.timings,
                },
                "limitations": ctx.limitations,
                "recommendedActions": recommended_actions(fusion.verdict, fusion.category),
                "externalTransmissions": ctx.transmissions,
                "entities": [
                    {"type": e.type, "value": e.value, "inputIds": sorted(e.input_ids)}
                    for e in ctx.entities.values()
                ],
                "summarySource": summary_source,
            }
        )
    ctx.step("done", 1.0)
    return report


def _recognize_file(ctx: AnalysisContext, item_id: str, name: str, data: bytes) -> Item:
    safe_name = re.sub(r"[^\w.\- ()]", "_", name)[:120] or "file"
    kind_info = sniff(data)
    item = Item(
        id=item_id,
        kind=KIND_BY_TYPE.get(kind_info.type, "file"),
        name=safe_name,
        data=data,
        detected_type=kind_info.type,
    )
    if len(data) > ctx.settings.max_file_bytes:
        item.status = "unsupported"
        ctx.limit(
            f"'{safe_name}' exceeds the {ctx.settings.max_file_bytes // 1048576} MB limit "
            "and was not analysed."
        )
    elif kind_info.type == "empty":
        item.status = "unreadable"
        ctx.limit(f"'{safe_name}' is empty; it could not be analysed.")
    elif not kind_info.supported:
        item.status = "unsupported"
        ctx.limit(
            f"'{safe_name}' was recognised as '{kind_info.type}', which Detecto does not "
            "analyse. It was not opened. This is not a sign that it is safe."
        )
        if kind_info.type in ("exe", "elf"):
            ctx.add_signal(
                Signal(
                    module="recognition",
                    kind="rule_match",
                    group=f"exec:{item_id}",
                    title="Executable program received",
                    reason=f"'{safe_name}' is an executable program. Never run programs sent by "
                    "strangers. It was not opened or executed.",
                    source="Detecto content recognition (magic bytes)",
                    strength=0.45,
                    confidence=0.95,
                    severity="high",
                    modality="document",
                    input_id=item_id,
                    categories={"other.malware": 1.0},
                )
            )
            item.status = "partial"
            antivirus.check_file(ctx, item_id, safe_name, data)
    item.modalities = {
        "image": ["image"],
        "pdf": ["document"],
        "docx": ["document"],
        "email": ["email"],
        "archive": ["archive"],
        "file": ["text"],
    }.get(item.kind, [])
    return item


def _extract(ctx: AnalysisContext, item: Item) -> list[tuple[str, bytes]]:
    s = ctx.settings
    assert item.data is not None  # noqa: S101 - guarded by caller
    if antivirus.check_file(ctx, item.id, item.name or "file", item.data):
        item.status = "partial"
        ctx.limit(f"'{item.name}' contains known malware, so its contents were not opened.")
        return []
    runner = get_runner()
    try:
        if item.kind == "image":
            res = runner.run(
                ex.extract_image, item.data, s.max_image_pixels, timeout=s.parse_timeout_s
            )
            item.extracted = res
            if not res.get("ok"):
                item.status = "unreadable"
                ctx.limit(f"'{item.name}': {res.get('error', 'image unreadable')}.")
                return []
            item.text = res["ocr"]["text"]
            item.qr = res.get("qr") or []
            if item.text.strip():
                item.modalities.append("ocr_text")
            if item.qr:
                item.modalities.append("qr")
            if res["ocr"].get("error") and not item.qr:
                item.status = "partial"
            return []
        if item.kind == "pdf":
            res = runner.run(
                ex.extract_pdf,
                item.data,
                s.max_pdf_pages,
                s.max_image_pixels,
                max(1, s.max_ocr_pages),
                timeout=s.parse_timeout_s,
            )
            item.extracted = res
            if not res.get("ok"):
                item.status = "unreadable" if not res.get("markers") else "partial"
                ctx.limit(f"'{item.name}': {res.get('error', 'PDF unreadable')}.")
                return []
            if res.get("rendered_pages"):
                _ocr_more_pages(ctx, item, res)
            ocr_texts = [o["text"] for o in res.get("image_ocr", []) if o.get("text")]
            item.text = res.get("text", "") + ("\n" + "\n".join(ocr_texts) if ocr_texts else "")
            item.urls = list(dict.fromkeys(res.get("links", [])))
            for o in res.get("image_ocr", []):
                item.qr.extend(o.get("qr") or [])
            if ocr_texts:
                item.modalities.append("ocr_text")
                how = (
                    f"the first {res['rendered_pages']} page(s) were rendered as images"
                    if res.get("rendered_pages")
                    else "its embedded page images were extracted"
                )
                ctx.limit(
                    f"'{item.name}' had little embedded text, so {how} and read with OCR; "
                    "the text may contain errors."
                )
                image_pages = int(res.get("image_ocr_pages") or 0)
                total = int(res.get("pages") or 0)
                if not res.get("rendered_pages") and image_pages and total > image_pages:
                    ctx.limit(
                        f"'{item.name}' is a scanned document with {total} pages; only images on "
                        f"the first {image_pages} were read with OCR. The rest were not analysed."
                    )
            elif len(item.text.strip()) < 20:
                ctx.limit(
                    f"'{item.name}' contains almost no extractable text (it may be a scanned "
                    "image) and OCR of its first pages found no readable text."
                )
                item.status = "partial"
            if item.text.strip():
                item.modalities.append("text")
            return []
        if item.kind == "docx":
            res = runner.run(
                ex.extract_docx,
                item.data,
                s.max_archive_total_bytes,
                s.max_archive_ratio,
                timeout=s.parse_timeout_s,
            )
            item.extracted = res
            if not res.get("ok"):
                item.status = "unreadable"
                ctx.limit(f"'{item.name}': {res.get('error', 'document unreadable')}.")
                return []
            item.text = res.get("text", "")
            item.urls = list(dict.fromkeys(res.get("links", [])))
            item.modalities.append("text")
            return []
        if item.kind == "email":
            res = runner.run(ex.extract_eml, item.data, timeout=s.parse_timeout_s)
            item.extracted = res
            if not res.get("ok"):
                item.status = "unreadable"
                ctx.limit(f"'{item.name}': {res.get('error', 'email unreadable')}.")
                return []
            subject = res["headers"].get("Subject", "")
            item.text = (f"Subject: {subject}\n\n" if subject else "") + res.get("body", "")
            item.urls = list(
                dict.fromkeys(
                    link["href"]
                    for link in res.get("links", [])
                    if link["href"].lower().startswith(("http", "www"))
                )
            )
            item.modalities.append("text")
            return [(c["name"], c["data"]) for c in res.get("children", [])]
        if item.kind == "archive":
            res = runner.run(
                ex.extract_zip,
                item.data,
                s.max_archive_members,
                s.max_archive_total_bytes,
                s.max_archive_ratio,
                timeout=s.parse_timeout_s,
            )
            item.extracted = {k: v for k, v in res.items() if k != "children"}
            if not res.get("ok"):
                item.status = "unreadable"
                ctx.limit(f"'{item.name}': {res.get('error', 'archive unreadable')}.")
                return []
            ctx.output("archive", item.id, res["members"])
            for m in res["members"]:
                if m.get("dangerous_extension"):
                    ctx.add_signal(
                        Signal(
                            module="archive",
                            kind="rule_match",
                            group=f"archive.exe:{item.id}",
                            title="Archive contains a risky file type",
                            reason=f"'{m['name']}' ({m['dangerous_extension']}) is commonly used to "
                            "deliver malware. Not executed.",
                            source="Detecto archive inspector",
                            strength=0.4,
                            confidence=0.9,
                            severity="high",
                            modality="archive",
                            input_id=item.id,
                            categories={"other.malware": 1.0},
                        )
                    )
            return [(c["name"], c["data"]) for c in res.get("children", [])]
        # plain text / html files
        raw = item.data.decode("utf-8", "replace")
        if item.detected_type == "html":
            item.text, links = ex.html_to_text(raw)
            item.urls = [lk["href"] for lk in links if lk["href"].lower().startswith("http")]
        else:
            item.text = raw
        return []
    except ParseTimeout as exc:
        item.status = "unreadable"
        ctx.limit(f"'{item.name}' could not be analysed: {exc}.")
    except ParseCrashed as exc:
        item.status = "unreadable"
        ctx.limit(f"'{item.name}' could not be analysed: {exc}.")
    return []


def _ocr_more_pages(ctx: AnalysisContext, item: Item, res: dict[str, Any]) -> None:
    """Scanned PDF: OCR pages 2..max_ocr_pages, one isolated parse per page, within a budget."""
    s = ctx.settings
    assert item.data is not None  # noqa: S101 - guarded by caller
    total = int(res.get("pages") or 0)
    wanted = min(total, max(1, s.max_ocr_pages))
    started = time.perf_counter()
    done = int(res["rendered_pages"])
    runner = get_runner()
    for index in range(1, wanted):
        if time.perf_counter() - started > s.ocr_total_budget_s:
            break
        ctx.note(f"Reading page {index + 1} of {wanted} with OCR", 0.2 + 0.18 * index / wanted)
        try:
            page = runner.run(
                ex.render_pdf_page, item.data, index, s.max_image_pixels, timeout=s.parse_timeout_s
            )
        except (ParseTimeout, ParseCrashed):
            ctx.limit(f"'{item.name}': OCR of page {index + 1} did not finish in time.")
            break
        done = index + 1
        if page is not None:
            res["image_ocr"].append(page)
    res["rendered_pages"] = done
    ctx.output("pdf.ocr_pages", item.id, {"read": done, "total": total})
    if total > done:
        ctx.limit(
            f"'{item.name}' is a scanned document with {total} pages; only the first {done} "
            "were read with OCR. The rest were not analysed."
        )


def _scope_summary(items: list[Item], ctx: AnalysisContext) -> str:
    """Short human-readable inventory of what checks ran for the executive summary."""
    parts: list[str] = []
    analyzed = [i for i in items if i.status in ("analyzed", "partial")]
    if analyzed:
        kinds = sorted({KIND_LABEL.get(i.kind, i.kind) for i in analyzed})
        parts.append(f"analysed {len(analyzed)} input(s) ({', '.join(kinds)})")
    mods = {m for i in analyzed for m in i.modalities}
    if "ocr_text" in mods:
        parts.append("extracted text with OCR")
    if "qr" in mods:
        parts.append("decoded QR payload(s)")
    n_urls = sum(len(i.urls) for i in analyzed)
    if n_urls:
        parts.append(f"checked {n_urls} link(s) across domain, TLS and threat-intelligence feeds")
    elif ctx.signals or any(i.text.strip() for i in analyzed):
        parts.append("ran pattern rules and text classification")
    return "; ".join(parts)


def _correlate(ctx: AnalysisContext, items: list[Item]) -> None:
    """Multi-file and compound attack-chain correlation."""
    groups = {s.group for s in ctx.signals}
    # Compound chains inside a single or multi-item submission:
    has_brand_text = any(
        g.startswith("text.brand_webmail:") or g == "rule:kyc_update" or g == "rule:account_threat"
        for g in groups
    )
    has_url_risk = any(
        g.startswith(
            (
                "url.lookalike:",
                "url.brand_path:",
                "url.short:",
                "domain.age:",
                "url.page_sensitive:",
            )
        )
        for g in groups
    )
    if has_brand_text and has_url_risk:
        ctx.add_signal(
            Signal(
                module="correlation",
                kind="rule_match",
                group="corr.chain:brand_phishing",
                title="Compound brand-phishing chain detected",
                reason="Account/KYC lure is paired with a suspicious, lookalike, shortened, or "
                "newly registered link — the classic credential-harvesting pattern.",
                source="Detecto multi-signal correlation",
                strength=0.25,
                confidence=0.9,
                severity="high",
                modality="text",
                categories={"communication.phishing": 0.6, "other.fake_website": 0.4},
            )
        )
    has_pay_lure = any(
        g
        in (
            "rule:upi_collect",
            "rule:upi_pin_receive",
            "rule:wrong_transfer",
            "image.payment_claim",
        )
        for g in groups
    )
    has_qr_or_chat = any(
        g.startswith(("qr.upi", "qr.payment")) or g == "rule:chat_redirect" for g in groups
    )
    if has_pay_lure and has_qr_or_chat:
        ctx.add_signal(
            Signal(
                module="correlation",
                kind="rule_match",
                group="corr.chain:payment_redirect",
                title="Compound payment-fraud chain detected",
                reason="Payment or refund claim is combined with a QR payment request or private "
                "chat redirect.",
                source="Detecto multi-signal correlation",
                strength=0.25,
                confidence=0.9,
                severity="high",
                modality="qr" if any(g.startswith("qr.") for g in groups) else "text",
                categories={"financial.upi": 1.0},
            )
        )
    has_urgency = "rule:urgency" in groups
    has_money = any(
        g in ("rule:advance_fee", "rule:job_fee", "rule:money_request", "rule:prize")
        for g in groups
    )
    if has_urgency and has_money and (has_url_risk or "rule:secrecy" in groups):
        ctx.add_signal(
            Signal(
                module="correlation",
                kind="rule_match",
                group="corr.chain:pressure_fee",
                title="Urgent payment pressure combined with suspicious destination or secrecy",
                reason="Time pressure, a payment/fee request, and either secrecy or a suspicious "
                "link appear together.",
                source="Detecto multi-signal correlation",
                strength=0.2,
                confidence=0.88,
                severity="high",
                modality="text",
                categories={"financial.advance_fee": 1.0},
            )
        )

    if len([i for i in items if i.status != "unsupported"]) < 2:
        return
    for ent in ctx.entities.values():
        if len(ent.input_ids) >= 2 and ent.type in (
            "upi",
            "phone",
            "domain",
            "email",
            "crypto_wallet",
        ):
            ctx.add_signal(
                Signal(
                    module="correlation",
                    kind="rule_match",
                    group=f"corr:{ent.type}:{ent.value}",
                    title=f"Same {ent.type.replace('_', ' ')} across evidence",
                    reason=f"'{ent.value}' appears in {', '.join(sorted(ent.input_ids))}. This links "
                    "the items together; it is context, not proof by itself.",
                    source="Detecto multi-file correlation",
                    strength=0.05,
                    confidence=0.95,
                    severity="info",
                    modality="text",
                )
            )
