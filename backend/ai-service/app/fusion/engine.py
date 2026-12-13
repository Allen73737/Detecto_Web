"""Fusion engine: weighted late fusion with hard-evidence floors.

1. Signals are grouped by finding (group key); each group contributes its strongest signal's
   effective strength e = strength x confidence (no double counting of the same finding).
2. Groups combine by noisy-OR:  risk = 100 x (1 - prod(1 - e_g)).
3. Hard evidence raises a floor: e.g. a threat-feed listing => risk >= 85.
4. "inconclusive" when nothing could be analysed or coverage is too thin to say anything.

riskScore is a heuristic severity score, NOT a probability. fraudProbability comes only from the
calibrated fraud model (app/modules/fraud_model.py) and is never derived from riskScore, or the
other way round. See docs/scoring-and-fusion.md.
"""

from dataclasses import dataclass, field
from typing import Any

from app.core.context import AnalysisContext, Signal
from app.modules.categories import label

FUSION_VERSION = "fusion-1.0.0"
BANDS: list[tuple[float, str]] = [
    (80, "critical"),
    (60, "high"),
    (40, "moderate"),
    (20, "limited"),
    (0, "low"),
]
SEVERITY_ORDER = ["info", "low", "medium", "high", "critical"]
MIN_TEXT_CHARS = 15


@dataclass
class FusionResult:
    verdict: str
    risk_score: float | None
    model_confidence: float | None
    external_evidence_strength: str
    category: dict[str, Any]
    findings: list[dict[str, Any]]
    modality_contribution: list[dict[str, Any]]
    details: dict[str, Any] = field(default_factory=dict)
    inconclusive_reason: str | None = None


def band(score: float) -> str:
    for threshold, name in BANDS:
        if score >= threshold:
            return name
    return "low"


def _effective(s: Signal) -> float:
    return max(0.0, min(1.0, s.strength * s.confidence))


def fuse(ctx: AnalysisContext, inputs: list[dict[str, Any]]) -> FusionResult:
    analyzed = [i for i in inputs if i["status"] in ("analyzed", "partial")]
    groups: dict[str, list[Signal]] = {}
    for s in ctx.signals:
        groups.setdefault(s.group, []).append(s)
    group_eff = {g: max(_effective(s) for s in sigs) for g, sigs in groups.items()}

    model_conf = round(max(ctx.model_confidences), 4) if ctx.model_confidences else None
    tiers = {s.external for s in ctx.signals if s.external}
    ext = next((t for t in ("strong", "moderate", "weak") if t in tiers), "none")

    # Category
    cat_scores: dict[str, float] = {}
    for g, sigs in groups.items():
        top = max(sigs, key=_effective)
        for cat, w in top.categories.items():
            cat_scores[cat] = cat_scores.get(cat, 0.0) + group_eff[g] * w
    ranked = sorted(cat_scores.items(), key=lambda kv: kv[1], reverse=True)
    total = sum(cat_scores.values())
    category = {
        "primary": ranked[0][0] if ranked else "unknown",
        "secondary": [c for c, _ in ranked[1:4]],
        "confidence": round(ranked[0][1] / total, 3) if ranked and total else 0.0,
    }

    findings: list[dict[str, Any]] = []
    for _g, sigs in sorted(groups.items(), key=lambda kv: group_eff[kv[0]], reverse=True):
        top = max(sigs, key=_effective)
        sev = max((s.severity for s in sigs), key=SEVERITY_ORDER.index)
        findings.append(
            {
                "id": f"f-{len(findings) + 1}",
                "title": top.title,
                "severity": sev,
                "description": top.reason,
                "supportingEvidenceIds": [s.id for s in sigs],
            }
        )

    mod: dict[str, float] = {}
    for g, sigs in groups.items():
        top = max(sigs, key=_effective)
        mod[top.modality] = mod.get(top.modality, 0.0) + group_eff[g]
    mod_total = sum(mod.values())
    modality_contribution = (
        [
            {"modality": m, "contribution": round(v / mod_total, 3)}
            for m, v in sorted(mod.items(), key=lambda kv: -kv[1])
        ]
        if mod_total
        else []
    )

    details: dict[str, Any] = {
        "method": "noisy-OR over finding groups (effective strength = strength x confidence) "
        "with hard-evidence floors",
        "version": FUSION_VERSION,
        "groups": {g: round(v, 4) for g, v in group_eff.items()},
        "bands": {name: t for t, name in BANDS},
        "categoryScores": {label(c): round(v, 4) for c, v in ranked},
    }

    def result(verdict: str, risk: float | None, reason: str | None = None) -> FusionResult:
        return FusionResult(
            verdict,
            risk,
            model_conf,
            ext,
            category,
            findings,
            modality_contribution,
            details,
            reason,
        )

    if not analyzed:
        return result("inconclusive", None, "None of the submitted content could be analysed.")

    prod = 1.0
    for v in group_eff.values():
        prod *= 1 - v
    risk = 100 * (1 - prod)
    floors = [s.floor for s in ctx.signals if s.floor is not None]
    if floors and max(floors) > risk:
        details["floorApplied"] = max(floors)
        risk = max(floors)
    risk = round(risk, 1)
    details["rawScore"] = risk

    text_chars = sum(i.get("textChars", 0) for i in analyzed)
    any_url = any(
        "url" in i["detectedModalities"] or "qr" in i["detectedModalities"] for i in analyzed
    )
    any_structure = any(i["kind"] in ("email", "pdf", "docx", "archive") for i in analyzed)
    if not ctx.signals and text_chars < MIN_TEXT_CHARS and not any_url and not any_structure:
        return result(
            "inconclusive", None, "Too little readable content was found to assess this submission."
        )
    if not ctx.signals and all(i["status"] == "partial" for i in analyzed):
        return result(
            "inconclusive",
            None,
            "Content could only be partially read and no indicators were found.",
        )
    return result(band(risk), risk)
