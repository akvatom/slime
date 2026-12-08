from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import require_flag
from app.core.rate_limit import list_rate_limit_keys
from app.models.core.user import User
from app.services.core.rate_limit_whitelist_service import RateLimitWhitelistService
from app.modules.core.metrics import get_metric_series_many
from app.services.core.valkey_token_service import ValkeyTokenService
from app.core.clickhouse import get_clickhouse_client

router = APIRouter()


class RateLimitWhitelistCreate(BaseModel):
    type: str
    value: str


@router.get("/")
def list_rate_limits(
    current_user: User = Depends(require_flag("rate_limits_view")),
):
    return list_rate_limit_keys()


@router.get("/whitelist")
def list_whitelist(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("rate_limits_view")),
):
    service = RateLimitWhitelistService(db)
    return service.get_active_items()


@router.post("/whitelist")
def create_whitelist_item(
    data: RateLimitWhitelistCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("rate_limits_manage")),
):
    if data.type not in ["ip", "role"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="type must be ip or role",
        )

    service = RateLimitWhitelistService(db)
    return service.create(data.type, data.value)


@router.delete("/whitelist/{item_id}")
def delete_whitelist_item(
    item_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("rate_limits_manage")),
):
    service = RateLimitWhitelistService(db)
    deleted = service.delete(item_id)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Whitelist item not found",
        )

    return {"detail": "Deleted"}


@router.post("/whitelist/refresh")
def refresh_whitelist_cache(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("rate_limits_manage")),
):
    service = RateLimitWhitelistService(db)
    return service.refresh_cache()

@router.get("/metrics")
def get_rate_limit_metrics(
    minutes: int = 60,
    current_user: User = Depends(require_flag("rate_limits_view")),
):
    if minutes not in [15, 60, 1440]:
        minutes = 60

    token_service = ValkeyTokenService()
    series = get_metric_series_many(["requests_total", "rate_limited_total"], minutes=minutes)

    return {
        "minutes": minutes,
        "requests_total": series["requests_total"],
        "rate_limited_total": series["rate_limited_total"],
        "active_sessions": len(token_service.list_sessions()),
    }

@router.get("/metrics/heatmap")
def get_load_heatmap(
    days: int = 7,
    current_user: User = Depends(require_flag("rate_limits_view")),
):
    client = get_clickhouse_client()

    query = """
        SELECT
            toDate(created_at) AS day,
            toHour(created_at) AS hour,
            count() AS total
        FROM audit_request_logs
        WHERE created_at >= now() - INTERVAL {days:UInt32} DAY
        GROUP BY day, hour
        ORDER BY day ASC, hour ASC
    """

    result = client.query(query, parameters={"days": days})

    rows = [
        {
            "day": str(row[0]),
            "hour": int(row[1]),
            "total": int(row[2]),
        }
        for row in result.result_rows
    ]

    return rows