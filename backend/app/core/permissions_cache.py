from sqlalchemy.orm import joinedload

from app.core.db import SessionLocal
from app.core.cache import get_cache, set_cache, delete_cache_by_prefix
from app.models.core.role_flag import RoleFlag
from app.models.core.user import User


PERMISSIONS_CACHE_PREFIX = "core:permissions:"
PERMISSIONS_CACHE_TTL_SECONDS = 900


def get_permissions_cache_key(user: User) -> str:
    return f"{PERMISSIONS_CACHE_PREFIX}{user.id}:{user.role_id or 0}"


def _load_permissions_from_db(db, user: User) -> list[str]:
    rows = (
        db.query(RoleFlag)
        .options(joinedload(RoleFlag.flag))
        .filter(RoleFlag.role_id == user.role_id)
        .all()
    )
    return [
        row.flag.code
        for row in rows
        if row.flag and row.flag.code
    ]


def get_user_permissions(db, user: User) -> list[str]:
    if not user.role_id:
        return []

    cache_key = get_permissions_cache_key(user)
    cached = get_cache(cache_key)

    if cached is not None:
        return cached

    flags = _load_permissions_from_db(db, user)
    set_cache(cache_key, flags, ttl_seconds=PERMISSIONS_CACHE_TTL_SECONDS)
    return flags


def get_user_permissions_short_lived(user: User) -> list[str]:
    """Resolve permission flags without pinning an endpoint DB Session.

    A cache hit uses no PostgreSQL connection. A cache miss opens a tiny
    dedicated Session and returns it to the pool immediately.
    """
    if not user.role_id:
        return []

    cache_key = get_permissions_cache_key(user)
    cached = get_cache(cache_key)
    if cached is not None:
        return cached

    db = SessionLocal()
    try:
        flags = _load_permissions_from_db(db, user)
    finally:
        db.close()

    # Cache I/O happens after the PostgreSQL checkout has already been returned.
    set_cache(cache_key, flags, ttl_seconds=PERMISSIONS_CACHE_TTL_SECONDS)
    return flags


def clear_permissions_cache() -> None:
    delete_cache_by_prefix(PERMISSIONS_CACHE_PREFIX)