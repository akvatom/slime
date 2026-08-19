import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from sqlalchemy.exc import TimeoutError as SQLAlchemyTimeoutError

from app.modules.core.metrics import incr_metric
from app.core.workload_guard import workload_guard_registry

from app.core.rate_limit import enforce_request_rate_limit


from app.api.router import api_router
from app.core.config import settings
from app.modules.registry import ENABLED_MODULES, is_module_enabled

from app.core.clickhouse import close_clickhouse_client, init_clickhouse_tables
from app.modules.module_loader import load_module_registries


class RateLimitMiddleware(BaseHTTPMiddleware):
    @staticmethod
    def _rate_limit_response(exc: HTTPException) -> JSONResponse:
        headers = {}
        if isinstance(exc.detail, dict):
            retry_after = exc.detail.get("retry_after_seconds")
            if retry_after is not None:
                try:
                    headers["Retry-After"] = str(max(0, int(retry_after)))
                except (TypeError, ValueError):
                    pass
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=headers,
        )

    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        if not path.startswith("/api/v1"):
            return await call_next(request)

        # Liveness/readiness must remain free from request telemetry so they can
        # still report event-loop health while audit/metrics traffic is saturated.
        if path.startswith("/api/v1/health"):
            return await call_next(request)

        incr_metric("requests_total")

        if path in ["/api/v1/auth/login", "/api/v1/auth/refresh"]:
            return await call_next(request)

        try:
            await enforce_request_rate_limit(request)
        except HTTPException as exc:
            return self._rate_limit_response(exc)

        return await call_next(request)


class WorkloadGuardMiddleware(BaseHTTPMiddleware):
    @staticmethod
    def _busy_response(rule) -> JSONResponse:
        incr_metric(f"{rule.response_code}_total")
        return JSONResponse(
            status_code=503,
            content={
                "detail": {
                    "code": rule.response_code,
                    "message": rule.response_message,
                    "retry_after_seconds": 1,
                }
            },
            headers={
                "Retry-After": "1",
                "X-Slime-Backpressure": rule.response_source,
            },
        )

    async def dispatch(self, request: Request, call_next):
        rules = workload_guard_registry.matching(request.method, request.url.path)
        if not rules:
            return await call_next(request)

        acquired = []
        try:
            for rule in rules:
                if not await rule.guard.acquire():
                    return self._busy_response(rule)
                acquired.append(rule)
            return await call_next(request)
        finally:
            for rule in reversed(acquired):
                rule.guard.release()


@asynccontextmanager
async def lifespan(app: FastAPI):

    audit_enabled = is_module_enabled("audit")

    if audit_enabled:
        from app.modules.audit.producer import set_audit_loop

        set_audit_loop(asyncio.get_running_loop())

    load_module_registries()

    init_clickhouse_tables()

    for module in ENABLED_MODULES:
        for hook in module.get("startup_hooks") or []:
            hook()

    if audit_enabled:
        from app.modules.audit.ws_pubsub import start_audit_ws_pubsub_listener

        await start_audit_ws_pubsub_listener()

    try:
        yield
    finally:
        try:
            if audit_enabled:
                from app.modules.audit.ws_pubsub import stop_audit_ws_pubsub_listener

                await stop_audit_ws_pubsub_listener()
        finally:
            close_clickhouse_client()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    debug=settings.DEBUG,
    lifespan=lifespan,
)

# Middleware order matters in Starlette/FastAPI:
# the last added middleware becomes the outer application layer.
# CORS must be added last so preflight and error responses still get CORS headers.
if is_module_enabled("audit"):
    from app.modules.audit.middleware import AuditMiddleware

    app.add_middleware(AuditMiddleware)

app.add_middleware(RateLimitMiddleware)
app.add_middleware(WorkloadGuardMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(SQLAlchemyTimeoutError)
async def sqlalchemy_pool_timeout_handler(_request: Request, _exc: SQLAlchemyTimeoutError):
    incr_metric("database_pool_timeout_total")
    return JSONResponse(
        status_code=503,
        content={
            "detail": {
                "code": "database_pool_busy",
                "message": "Database connection capacity is busy; retry shortly",
                "retry_after_seconds": 1,
            }
        },
        headers={"Retry-After": "1", "X-Slime-Backpressure": "database-pool"},
    )

app.include_router(api_router, prefix="/api/v1")



@app.get("/")
def root():
    return {"message": "Slime API is running"}