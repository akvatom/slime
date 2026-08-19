from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status

from app.core.permissions_cache import get_user_permissions
from app.models.core.user import User

GEO_REQUIRED_FLAG = "geo_required"


def user_requires_geo(db, user: User | None) -> bool:
    if not user or not user.role_id:
        return False

    return GEO_REQUIRED_FLAG in set(get_user_permissions(db, user))


def is_valid_geo_payload(geo: dict[str, Any] | None) -> bool:
    if not isinstance(geo, dict):
        return False

    if geo.get("error") or geo.get("code"):
        return False

    latitude = geo.get("latitude")
    longitude = geo.get("longitude")

    try:
        lat = float(latitude)
        lon = float(longitude)
    except (TypeError, ValueError):
        return False

    if not (-90 <= lat <= 90):
        return False

    if not (-180 <= lon <= 180):
        return False

    return True


def require_geo_if_role_requires_it(
    db,
    user: User | None,
    geo: dict[str, Any] | None,
    *,
    action: str = "authorization",
) -> None:
    if not user_requires_geo(db, user):
        return

    if is_valid_geo_payload(geo):
        return

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"Geolocation is required for this role before {action}",
    )
