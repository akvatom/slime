from __future__ import annotations

import asyncio
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Response, status
from sqlalchemy import text

from app.core.clickhouse import get_clickhouse_client
from app.core.db import engine, get_db_pool_stats
from app.core.valkey import valkey_client
from app.core.valkey_stream_buffer import buffered_stream_stats
from app.core.workload_guard import workload_guard_registry

router = APIRouter(prefix="/health", tags=["health"])
_health_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="slime-health")


def _timed_check(name: str, fn) -> tuple[str, bool, float]:
    started = time.perf_counter()
    try:
        fn()
        ok = True
    except Exception:
        ok = False
    elapsed_ms = round((time.perf_counter() - started) * 1000.0, 2)
    return name, ok, elapsed_ms


def _check_postgres() -> None:
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))


def _check_valkey() -> None:
    if not valkey_client.ping():
        raise RuntimeError("Valkey ping returned false")


def _check_clickhouse() -> None:
    get_clickhouse_client().query("SELECT 1")


def _readiness_checks() -> dict:
    results = [
        _timed_check("postgres", _check_postgres),
        _timed_check("valkey", _check_valkey),
        _timed_check("clickhouse", _check_clickhouse),
    ]
    checks = {name: ok for name, ok, _ in results}
    latency_ms = {name: latency for name, _, latency in results}
    return {
        "checks": checks,
        "latency_ms": latency_ms,
        "db_pool": get_db_pool_stats(),
        "workload_guards": workload_guard_registry.snapshot(),
        "telemetry_buffers": buffered_stream_stats(),
    }


@router.get("")
async def health():
    # Deliberately event-loop-only: no DB, Valkey, ClickHouse or worker-thread use.
    return {"status": "ok"}


@router.get("/live")
async def live():
    # If this endpoint itself stalls, the event loop/proxy path is unhealthy.
    return {"status": "ok", "loop": "responsive"}


@router.get("/ready")
async def ready(response: Response):
    # Readiness uses a tiny dedicated executor so an exhausted FastAPI/AnyIO
    # worker thread pool cannot make the health endpoint disappear with it.
    loop = asyncio.get_running_loop()
    payload = await loop.run_in_executor(_health_executor, _readiness_checks)
    is_ready = all(payload["checks"].values())
    response.status_code = status.HTTP_200_OK if is_ready else status.HTTP_503_SERVICE_UNAVAILABLE
    return {
        "status": "ok" if is_ready else "degraded",
        **payload,
    }
