"""Image scam analyzer: document-type cues from OCR text and metadata.

Detects what an image CLAIMS to be (payment confirmation, receipt, invoice, offer letter,
brand notice) so the claims can be checked. It does NOT perform deepfake or pixel-forensic
manipulation detection.
"""

import re
from typing import Any

from app.core.context import AnalysisContext, Signal
from app.modules.ocr import LOW_CONFIDENCE

_F = re.IGNORECASE
PAYMENT_SCREEN = re.compile(
    r"\b(payment (successful|completed|received)|paid successfully|"
    r"transaction (successful|id)|upi (ref|transaction)|utr\b|rrn\b|"
    r"money (sent|received)|amount credited|paid via|debited from|credited to)\b",
    _F,
)
RECEIPT = re.compile(r"\b(receipt|invoice|bill no|tax invoice|gstin|amount due|total amount)\b", _F)
OFFER_LETTER = re.compile(
    r"\b(offer letter|appointment letter|letter of (offer|appointment)|"
    r"joining date|annual (ctc|package)|we are pleased to (offer|inform))\b",
    _F,
)
BANK_NOTICE = re.compile(
    r"\b(kyc (update|pending|expired)|account (blocked|suspended)|credit card reward|netbanking)\b",
    _F,
)
EDITORS = re.compile(
    r"photoshop|gimp|canva|picsart|snapseed|pixlr|lightroom|paint|pixellab|remini|inshot|photopea|figma",
    _F,
)


def analyze_image_content(ctx: AnalysisContext, input_id: str, extracted: dict[str, Any]) -> None:
    ocr_res = extracted.get("ocr") or {}
    text = ocr_res.get("text") or ""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    ctx.output(
        "image",
        input_id,
        {
            "width": extracted.get("width"),
            "height": extracted.get("height"),
            "format": extracted.get("format"),
            "exif": extracted.get("exif"),
            "ocr": {
                "engine": ocr_res.get("engine"),
                "meanConfidence": ocr_res.get("meanConfidence"),
                "chars": len(text.strip()),
                "lines": len(lines),
                "regions": len(ocr_res.get("regions") or []),
                "lowConfidenceRegions": sum(
                    1 for r in ocr_res.get("regions") or [] if r["confidence"] < LOW_CONFIDENCE
                ),
            },
            "qrCodes": len(extracted.get("qr") or []),
        },
    )
    if ocr_res.get("error"):
        ctx.limit(
            f"OCR unavailable for {input_id}: {ocr_res['error']}. Text in the image was not "
            "analysed."
        )
    elif ocr_res.get("meanConfidence") is not None and ocr_res["meanConfidence"] < LOW_CONFIDENCE:
        ctx.limit(
            f"OCR confidence for {input_id} is low ({ocr_res['meanConfidence']:.2f}); "
            "extracted text may contain errors."
        )
    elif not text.strip() and not extracted.get("qr"):
        ctx.limit(f"No readable text or QR code was found in {input_id}.")

    software = (extracted.get("exif") or {}).get("Software", "")
    if software and EDITORS.search(software):
        ctx.add_signal(
            Signal(
                module="image",
                kind="rule_match",
                group="image.editor",
                title="Image edited in an editor",
                reason=f"Metadata says the image was saved by '{software}'. Screenshots of real "
                "payments are not normally edited. Metadata can be stripped or faked: weak signal.",
                source="Image metadata (EXIF)",
                strength=0.12,
                confidence=0.7,
                severity="low",
                modality="image",
                input_id=input_id,
            )
        )

    if PAYMENT_SCREEN.search(text):
        ctx.add_signal(
            Signal(
                module="image",
                kind="rule_match",
                group="image.payment_claim",
                title="Image claims to show a completed payment",
                reason="Payment screenshots are easy to fake. Confirm the credit in your own bank or "
                "UPI app (not from a screenshot or SMS) before releasing goods or money.",
                source="Detecto image analyzer (OCR cues)",
                strength=0.15,
                confidence=0.75,
                severity="low",
                modality="image",
                input_id=input_id,
                categories={"other.marketplace": 0.5, "financial.upi": 0.5},
            )
        )
    if RECEIPT.search(text):
        ctx.output("image.document_type", input_id, "receipt_or_invoice")
    if OFFER_LETTER.search(text):
        ctx.output("image.document_type", input_id, "offer_letter")
    if BANK_NOTICE.search(text):
        ctx.output("image.document_type", input_id, "bank_or_kyc_notice")
