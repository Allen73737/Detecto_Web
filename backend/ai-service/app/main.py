"""Detecto AI service entrypoint. Only the gateway should call this service."""

import logging
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.responses import Response

from app.api import health, v1
from app.core.config import SERVICE_VERSION, get_settings
from app.core.logging import configure_logging
from app.modules.threat_intel import get_feed_store, start_feed_refresher
from app.schemas.common import ErrorBody, ErrorResponse
from app.security.safe_parse import get_runner

logger = logging.getLogger("detecto.ai")


class RequestIdMiddleware(BaseHTTPMiddleware):
    """Propagates the gateway's X-Request-Id (or creates one) for log correlation."""

    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        incoming = request.headers.get("x-request-id", "")
        request_id = incoming if 0 < len(incoming) <= 128 else str(uuid.uuid4())
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-Id"] = request_id
        return response


def _error(request: Request, status: int, code: str, message: str) -> JSONResponse:
    body = ErrorResponse(
        error=ErrorBody(
            code=code, message=message, requestId=getattr(request.state, "request_id", None)
        )
    )
    return JSONResponse(status_code=status, content=body.model_dump())


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    get_feed_store(settings.feeds_dir)  # load cached feeds
    if settings.feeds_enabled and settings.network_lookups:
        start_feed_refresher(settings.feeds_dir, settings.feeds_refresh_hours)
    get_runner().warmup()
    from app.modules.feature_models import load_feature_models
    from app.modules.fraud_model import load_fraud_model
    from app.modules.text_model import load_text_model

    load_text_model(settings.models_dir)
    load_fraud_model(settings.models_dir)
    load_feature_models(settings.models_dir)
    if not settings.internal_token:
        logger.warning("DETECTO_INTERNAL_TOKEN is not set; internal API is unauthenticated")
    yield
    get_runner().shutdown()


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level)

    app = FastAPI(
        title="Detecto AI Service",
        version=SERVICE_VERSION,
        lifespan=lifespan,
        docs_url=None if settings.env == "production" else "/docs",
        redoc_url=None,
    )
    app.add_middleware(RequestIdMiddleware)
    app.include_router(health.router)
    app.include_router(v1.router)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = {
            404: "NOT_FOUND",
            401: "UNAUTHORIZED",
            413: "PAYLOAD_TOO_LARGE",
            422: "VALIDATION_ERROR",
        }.get(exc.status_code, "HTTP_ERROR")
        return _error(request, exc.status_code, code, str(exc.detail))

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        return _error(request, 422, "VALIDATION_ERROR", "Request validation failed.")

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, exc: Exception) -> JSONResponse:
        # Log the type only: never stack traces in responses, never submitted content in logs.
        logger.error(
            "unhandled error: %s",
            type(exc).__name__,
            extra={"request_id": getattr(request.state, "request_id", None)},
        )
        return _error(request, 500, "INTERNAL_ERROR", "An internal error occurred.")

    return app


app = create_app()
