import json
from typing import Any

from app.core.valkey import valkey_client


def get_cache(key: str) -> Any | None:
    raw = valkey_client.get(key)

    if not raw:
        return None

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return None


def set_cache(key: str, value: Any, ttl_seconds: int = 300) -> None:
    valkey_client.setex(
        key,
        ttl_seconds,
        json.dumps(value, ensure_ascii=False),
    )


def delete_cache(key: str) -> None:
    valkey_client.delete(key)


def delete_cache_by_prefix(prefix: str) -> None:
    for key in valkey_client.scan_iter(f"{prefix}*"):
        valkey_client.delete(key)