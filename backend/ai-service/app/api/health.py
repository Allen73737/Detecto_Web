from datetime import UTC, datetime

from fastapi import APIRouter

from app.core.config import SERVICE_NAME, SERVICE_VERSION
from app.schemas.common import HealthResponse

router = APIRouter()


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=SERVICE_NAME,
        version=SERVICE_VERSION,
        time=datetime.now(UTC).isoformat(),
    )
