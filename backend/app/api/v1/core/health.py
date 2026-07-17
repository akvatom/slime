from fastapi import APIRouter, Response, status

from app.core.clickhouse import get_clickhouse_client
from app.core.db import SessionLocal
from app.core.valkey import valkey_client
from sqlalchemy import text

router = APIRouter(prefix="/health", tags=["health"])


@router.get("")
def health():
    return {
        "status": "ok",
    }


@router.get("/ready")
def ready(response: Response):
    checks = {
        "postgres": False,
        "valkey": False,
        "clickhouse": False,
    }

    db = None
    try:
        db = SessionLocal()
        db.execute(text("SELECT 1"))
        checks["postgres"] = True
    except Exception:
        checks["postgres"] = False
    finally:
        if db is not None:
            db.close()

    try:
        checks["valkey"] = bool(valkey_client.ping())
    except Exception:
        checks["valkey"] = False

    try:
        get_clickhouse_client().query("SELECT 1")
        checks["clickhouse"] = True
    except Exception:
        checks["clickhouse"] = False

    is_ready = all(checks.values())
    response.status_code = (
        status.HTTP_200_OK if is_ready else status.HTTP_503_SERVICE_UNAVAILABLE
    )

    return {
        "status": "ok" if is_ready else "degraded",
        "checks": checks,
    }
