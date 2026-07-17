from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware

from app.modules.core.metrics import incr_metric
from app.core.valkey import valkey_client

from app.core.rate_limit import (
    check_rate_limit,
    get_client_ip,
    get_role_limits,
    get_token_payload,
    get_user_agent_hash,
    get_ban_key,
    is_ip_banned,
    is_whitelisted_ip,
    is_whitelisted_role,
)

from app.api.router import api_router
from app.core.config import settings
from app.modules.registry import ENABLED_MODULES

from app.core.clickhouse import close_clickhouse_client, init_clickhouse_tables
from app.modules.module_loader import load_module_registries


class RateLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        if not path.startswith("/api/v1"):
            return await call_next(request)
        
        incr_metric("requests_total")

        if path in ["/api/v1/auth/login", "/api/v1/auth/refresh"]:
            return await call_next(request)

        ip = get_client_ip(request)
        if is_ip_banned(ip):
            raise HTTPException(
                status_code=429,
                detail={
                    "message": "IP temporarily banned",
                    "retry_after_seconds": valkey_client.ttl(get_ban_key(ip)),
                },
            )

        ua_hash = get_user_agent_hash(request)

        burst_key = f"rate:burst:{ip}:{ua_hash}:{path}"

        check_rate_limit(
            burst_key,
            limit=settings.RATE_LIMIT_BURST_LIMIT,
            window_seconds=settings.RATE_LIMIT_BURST_WINDOW_SECONDS,
            ip=ip,
            reason="burst",
        )

        if is_whitelisted_ip(ip):
            return await call_next(request)

        payload = get_token_payload(request)

        if payload and payload.get("sub"):
            user_id = payload.get("sub")
            role = payload.get("role")

            if is_whitelisted_role(role):
                return await call_next(request)

            limit, window_seconds = get_role_limits(role, "general")
            key = f"rate:user:general:{user_id}:{ip}:{ua_hash}"
            check_rate_limit(
                key,
                limit=limit,
                window_seconds=window_seconds,
                ip=ip,
                reason="general",
            )
        else:
            key = f"rate:ip:general:{ip}:{ua_hash}"
            check_rate_limit(
                key,
                limit=settings.RATE_LIMIT_ANON_LIMIT,
                window_seconds=settings.RATE_LIMIT_ANON_WINDOW_SECONDS,
                ip=ip,
                reason="general_anon",
            )

        return await call_next(request)
    

@asynccontextmanager
async def lifespan(app: FastAPI):
    load_module_registries()
    init_clickhouse_tables()

    for module in ENABLED_MODULES:
        for hook in module.get("startup_hooks") or []:
            hook()

    try:
        yield
    finally:
        close_clickhouse_client()

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    debug=settings.DEBUG,
    lifespan=lifespan,
)

# Middleware order matters in Starlette/FastAPI.

app.add_middleware(RateLimitMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")



@app.get("/")
def root():
    return {"message": "Slime API is running"}