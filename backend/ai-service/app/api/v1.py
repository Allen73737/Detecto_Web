"""Internal v1 API. Only the gateway may call it (X-Internal-Token)."""

import hmac
import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field

from app.core.config import Settings, get_settings
from app.fusion.engine import BANDS, FUSION_VERSION
from app.intelligence.campaigns import find_campaigns, match_campaign
from app.intelligence.graph import build_graph
from app.intelligence.similarity import similar
from app.investigation.agent import investigate
from app.jobs import jobs
from app.modules import antivirus
from app.modules.domain import domain_intel
from app.modules.feature_models import load_feature_models
from app.modules.fraud_model import load_fraud_model
from app.modules.rules import RULES, RULESET_VERSION
from app.modules.text_model import load_text_model
from app.modules.threat_intel import get_feed_store
from app.modules.url_features import lookalike
from app.recognition.entities import extract_entities, registered_domain
from app.schemas.report import JobStatus
from app.security.redaction import redact_value

MAX_FILES = 10


def require_internal(
    x_internal_token: Annotated[str | None, Header()] = None,
    settings: Settings = Depends(get_settings),
) -> Settings:  # noqa: B008
    if settings.internal_token and not hmac.compare_digest(
        settings.internal_token, x_internal_token or ""
    ):
        raise HTTPException(status_code=401, detail="invalid internal token")
    return settings


Auth = Annotated[Settings, Depends(require_internal)]
router = APIRouter(prefix="/v1")


class JobOptions(BaseModel):
    text: str | None = Field(default=None, max_length=50_000)
    blocklist: list[dict[str, str]] = Field(default_factory=list, max_length=10_000)
    retentionHours: float = Field(default=24, gt=0, le=24 * 90)  # noqa: N815


@router.post("/jobs", status_code=202)
async def create_job(
    settings: Auth,
    payload: Annotated[str, Form()] = "{}",
    files: Annotated[list[UploadFile] | None, File()] = None,
) -> dict[str, str]:
    try:
        opts = JobOptions.model_validate(json.loads(payload or "{}"))
    except (ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=422, detail="invalid payload") from exc
    uploads = files or []
    if len(uploads) > MAX_FILES:
        raise HTTPException(status_code=413, detail=f"at most {MAX_FILES} files")
    blobs: list[tuple[str, bytes]] = []
    for f in uploads:
        data = await f.read(settings.max_file_bytes + 1)
        blobs.append((f.filename or "file", data))
    if not blobs and not (opts.text and opts.text.strip()):
        raise HTTPException(status_code=422, detail="nothing to analyze")
    job_id = jobs.submit(settings, opts.text, blobs, opts.blocklist, opts.retentionHours)
    return {"jobId": job_id}


@router.get("/jobs/{job_id}", response_model=JobStatus, response_model_by_alias=True)
def get_job(job_id: str, _s: Auth) -> JobStatus:
    job = jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="job not found")
    return JobStatus(
        job_id=job.id,
        status=job.stage,
        stage=job.stage,
        progress=job.progress,
        detail=job.detail,
        report=job.report,
        error=job.error,
    )


@router.delete("/jobs/{job_id}", status_code=204)
def delete_job(job_id: str, _s: Auth) -> None:
    jobs.delete(job_id)


@router.get("/domains/{domain}")
def domain_lookup(domain: str, settings: Auth) -> dict[str, Any]:
    domain = domain.strip().lower().rstrip(".")
    if not domain or len(domain) > 253 or "/" in domain:
        raise HTTPException(status_code=422, detail="invalid domain")
    brand, reason = lookalike(domain)
    store = get_feed_store(settings.feeds_dir)
    hits = store.lookup(f"http://{domain}/")
    out: dict[str, Any] = {
        "domain": domain,
        "registeredDomain": registered_domain(domain),
        "lookalike": {"brand": brand, "reason": reason},
        "threatIntel": [
            {"source": h.source, "matched": h.matched, "listedAt": h.listed_at} for h in hits
        ],
        "feedsAvailable": store.available(),
        "intel": None,
        "externalTransmissions": [],
        "note": "Domain age and DNS facts are context, not proof of fraud.",
    }
    if settings.network_lookups:
        out["intel"] = domain_intel(domain).to_dict()
        out["externalTransmissions"] = [
            {"service": "DNS resolver, rdap.org, target host (TLS)", "what": "domain name"}
        ]
    return out


class InvestigateBody(BaseModel):
    case: dict[str, Any]
    evidence: list[dict[str, Any]] = Field(default_factory=list, max_length=100)


@router.post("/investigate")
def run_investigation(body: InvestigateBody, settings: Auth) -> dict[str, Any]:
    return investigate(settings, body.case, body.evidence)


class SimilarBody(BaseModel):
    text: str = Field(max_length=10_000)
    entries: list[dict[str, str]] = Field(default_factory=list, max_length=5000)
    k: int = Field(default=8, ge=1, le=25)


@router.post("/similar")
def similar_search(body: SimilarBody, settings: Auth) -> dict[str, Any]:
    return similar(body.text, body.entries, settings.models_dir, body.k)


class GraphBody(BaseModel):
    entries: list[dict[str, Any]] = Field(default_factory=list, max_length=5000)


@router.post("/graph")
def fraud_graph(body: GraphBody, _s: Auth) -> dict[str, Any]:
    return build_graph(body.entries)


class CampaignBody(BaseModel):
    entries: list[dict[str, Any]] = Field(default_factory=list, max_length=5000)
    text: str | None = Field(default=None, max_length=10_000)


@router.post("/campaigns")
def scam_campaigns(body: CampaignBody, _s: Auth) -> dict[str, Any]:
    out = find_campaigns(body.entries)
    if body.text:
        out["match"] = match_campaign(body.text, body.entries, found=out["campaigns"])
    return out


class EntitiesBody(BaseModel):
    text: str = Field(max_length=20_000)


@router.post("/entities")
def entities(body: EntitiesBody, _s: Auth) -> dict[str, Any]:
    found = extract_entities(body.text)
    uniq = {(e.type, redact_value(e.type, e.value)) for e in found}
    return {"entities": [{"type": t, "value": v} for t, v in sorted(uniq)]}


@router.get("/intel/status")
def intel_status(settings: Auth) -> dict[str, Any]:
    return {
        **get_feed_store(settings.feeds_dir).stats(),
        "antivirus": antivirus.status(settings),
    }


@router.post("/intel/refresh")
def intel_refresh(settings: Auth) -> dict[str, str]:
    return get_feed_store(settings.feeds_dir).refresh()


@router.get("/intel/search")
def intel_search(
    settings: Auth, q: Annotated[str, Query(min_length=3, max_length=200)]
) -> dict[str, Any]:
    return {"results": get_feed_store(settings.feeds_dir).search(q)}


@router.get("/models")
def models(settings: Auth) -> dict[str, Any]:
    model = load_text_model(settings.models_dir)
    fraud = load_fraud_model(settings.models_dir)
    return {
        "fraudModel": fraud.meta if fraud else None,
        "featureModels": {k: m.meta for k, m in load_feature_models(settings.models_dir).items()},
        "textClassifier": model.meta if model else None,
        "rules": {
            "version": RULESET_VERSION,
            "count": len(RULES),
            "rules": [
                {"id": r.id, "title": r.title, "weight": r.weight, "categories": list(r.categories)}
                for r in RULES
            ],
        },
        "fusion": {"version": FUSION_VERSION},
    }


@router.post("/models/evaluate")
def evaluate(settings: Auth) -> dict[str, Any]:
    """Re-run the current model on the held-out test split (real computation)."""
    from sklearn.metrics import average_precision_score, f1_score, precision_score, recall_score

    model = load_text_model(settings.models_dir)
    path = settings.models_dir / "eval_test.jsonl"
    if model is None or not path.exists():
        raise HTTPException(status_code=404, detail="model or evaluation split not available")
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]
    scores = [model.score(r["text"]) for r in rows]
    y = [r["label"] for r in rows]
    pred = [int(s >= 0.5) for s in scores]
    return {
        "model": model.version,
        "n": len(rows),
        "positives": sum(y),
        "precision": round(float(precision_score(y, pred)), 4),
        "recall": round(float(recall_score(y, pred)), 4),
        "f1": round(float(f1_score(y, pred)), 4),
        "prAuc": round(float(average_precision_score(y, scores)), 4),
        "split": "held-out test split (UCI SMS Spam Collection)",
    }


@router.get("/datasets")
def datasets(settings: Auth) -> dict[str, Any]:
    model = load_text_model(settings.models_dir)
    fraud = load_fraud_model(settings.models_dir)
    out: list[dict[str, Any]] = [{"usedBy": "spam model", **model.meta["dataset"]}] if model else []
    if fraud:
        out += [{"usedBy": "fraud model", **src} for src in fraud.meta["data"]["sources"]]
    return {"datasets": out}


@router.get("/experiments")
def experiments(settings: Auth) -> dict[str, Any]:
    p = settings.models_dir.parent / "training" / "reports" / "experiments.json"
    out: dict[str, Any] = (
        json.loads(p.read_text(encoding="utf-8")) if p.exists() else {"candidates": []}
    )
    for name in ("fraud_baseline", "fraud_transformers"):
        report = p.parent / f"{name}.json"
        if report.exists():
            out[name] = json.loads(report.read_text(encoding="utf-8"))
    return out


@router.get("/fusion/config")
def fusion_config(_s: Auth) -> dict[str, Any]:
    return {
        "version": FUSION_VERSION,
        "bands": [{"min": t, "verdict": v} for t, v in BANDS],
        "method": "noisy-OR over finding groups with hard-evidence floors",
        "floors": {
            "threat feed listing": 85,
            "Google Safe Browsing": 85,
            "Detecto blacklist": 80,
            "VirusTotal (3+ engines)": 70,
            "Spamhaus DBL": 70,
        },
        "rules": [{"id": r.id, "weight": r.weight} for r in RULES],
    }
