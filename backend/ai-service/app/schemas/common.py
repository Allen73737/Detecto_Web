"""Shared contract models. These Pydantic models are the source of truth for the
API contract; TypeScript mirrors live in frontend/src/lib/types.ts and
backend/gateway/src/types/api.ts."""

from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: str
    version: str
    time: str


class ErrorBody(BaseModel):
    code: str
    message: str
    requestId: str | None = None  # noqa: N815 - camelCase is the wire format


class ErrorResponse(BaseModel):
    error: ErrorBody
