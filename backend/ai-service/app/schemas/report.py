"""The Detecto report contract. SOURCE OF TRUTH.

TypeScript mirrors are GENERATED from these models by `scripts/gen_ts_contract.py`
into frontend/src/lib/contract.ts and backend/gateway/src/types/contract.ts.
CI runs the generator with --check to detect drift.

Four quantities are deliberately separate and must never be conflated:
- modelConfidence: confidence of the ML model in its own prediction (0-1) or null
- fraudProbability: calibrated probability of fraud (0-1); null unless calibrated
- riskScore: heuristic 0-100 severity score from fusion; NOT a probability
- externalEvidenceStrength: strength of independent external evidence
"""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


InputKind = Literal["text", "url", "image", "pdf", "docx", "email", "archive", "file"]
InputStatus = Literal["analyzed", "unsupported", "unreadable", "partial"]
Modality = Literal["text", "url", "image", "ocr_text", "qr", "document", "email", "archive"]
Verdict = Literal["low", "limited", "moderate", "high", "critical", "inconclusive"]
EvidenceStrength = Literal["none", "weak", "moderate", "strong"]
Severity = Literal["info", "low", "medium", "high", "critical"]
EvidenceKind = Literal["verified_external", "model_inference", "rule_match"]
Priority = Literal["immediate", "recommended", "optional"]
EntityType = Literal["url", "domain", "email", "phone", "upi", "ip", "crypto_wallet", "org"]
ScanStage = Literal[
    "queued", "recognizing", "extracting", "analyzing", "fusing", "reporting", "done", "failed"
]


class ReportInput(CamelModel):
    id: str
    kind: InputKind
    name: str | None = None
    detected_modalities: list[Modality]
    status: InputStatus
    detected_type: str | None = None
    size_bytes: int | None = None
    redacted_text: str | None = Field(
        default=None, description="Extracted text after PII redaction; spans index into this."
    )
    parent_id: str | None = None


class Category(CamelModel):
    primary: str
    secondary: list[str]
    confidence: float = Field(ge=0, le=1)


class Finding(CamelModel):
    id: str
    title: str
    severity: Severity
    description: str
    supporting_evidence_ids: list[str]


class Evidence(CamelModel):
    id: str
    module: str
    reason: str
    source: str
    timestamp: str
    confidence: float = Field(ge=0, le=1)
    kind: EvidenceKind
    input_id: str | None = None


class HighlightedSpan(CamelModel):
    input_id: str
    start: int
    end: int
    label: str
    weight: float


class FeatureContribution(CamelModel):
    feature: str
    contribution: float
    module: str
    input_id: str | None = None


class ModalityContribution(CamelModel):
    modality: str
    contribution: float = Field(ge=0, le=1)


class Explanations(CamelModel):
    highlighted_spans: list[HighlightedSpan]
    feature_contributions: list[FeatureContribution]
    modality_contribution: list[ModalityContribution]


class Technical(CamelModel):
    module_outputs: dict[str, Any]
    model_versions: dict[str, str]
    fusion_details: dict[str, Any]
    timings: dict[str, float]


class RecommendedAction(CamelModel):
    priority: Priority
    action: str
    rationale: str


class ExternalTransmission(CamelModel):
    service: str
    what: str
    when: str


class Entity(CamelModel):
    type: EntityType
    value: str
    input_ids: list[str]


class Report(CamelModel):
    id: str
    created_at: str
    expires_at: str
    inputs: list[ReportInput]
    verdict: Verdict
    risk_score: float | None = Field(ge=0, le=100)
    model_confidence: float | None = Field(ge=0, le=1)
    fraud_probability: float | None = Field(ge=0, le=1)
    external_evidence_strength: EvidenceStrength
    category: Category
    executive_summary: str
    findings: list[Finding]
    evidence: list[Evidence]
    explanations: Explanations
    technical: Technical
    limitations: list[str]
    recommended_actions: list[RecommendedAction]
    external_transmissions: list[ExternalTransmission]
    entities: list[Entity]
    summary_source: Literal["template", "llm"]


class JobStatus(CamelModel):
    job_id: str
    status: ScanStage
    stage: ScanStage
    progress: float = Field(ge=0, le=1)
    detail: str | None = Field(
        default=None,
        description="Short user-facing note on the current step, e.g. 'Reading page 2 of 3 with "
        "OCR'. Never contains submitted content.",
    )
    report: Report | None = None
    error: str | None = None
