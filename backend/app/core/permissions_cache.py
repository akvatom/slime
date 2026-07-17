from app.core.cache import get_cache, set_cache, delete_cache_by_prefix
from app.models.core.role_flag import RoleFlag
from app.models.core.user import User


PERMISSIONS_CACHE_PREFIX = "core:permissions:"
PERMISSIONS_CACHE_TTL_SECONDS = 900


def get_permissions_cache_key(user: User) -> str:
    return f"{PERMISSIONS_CACHE_PREFIX}{user.id}:{user.role_id or 0}"


def get_user_permissions(db, user: User) -> list[str]:
    if not user.role_id:
        return []

    cache_key = get_permissions_cache_key(user)
    cached = get_cache(cache_key)

    if cached is not None:
        return cached

    rows = (
        db.query(RoleFlag)
        .filter(RoleFlag.role_id == user.role_id)
        .all()
    )

    flags = [
        row.flag.code
        for row in rows
        if row.flag and row.flag.code
    ]

    set_cache(cache_key, flags, ttl_seconds=PERMISSIONS_CACHE_TTL_SECONDS)

    return flags


def clear_permissions_cache() -> None:
    delete_cache_by_prefix(PERMISSIONS_CACHE_PREFIX)