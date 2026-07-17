from fastapi import HTTPException, Request, status
import hashlib

from app.core.config import settings
from app.core.valkey import valkey_client
from app.core.security import decode_token
from app.services.core.rate_limit_whitelist_service import RateLimitWhitelistService
from app.modules.core.metrics import incr_metric
from app.core.audit import audit_event
from app.core.valkey_keys import valkey_key

BAN_PREFIX = "rate:ban:"
ABUSE_PREFIX = "rate:abuse:"

BAN_THRESHOLD = 10
BAN_WINDOW_SECONDS = 300
BAN_SECONDS = 900

RATE_LIMITS_BY_ROLE = {
    "admin": {
        "general": (2000, 60),
        "danger": (300, 60),
    },
    "manager": {
        "general": (800, 60),
        "danger": (100, 60),
    },
    "employee": {
        "general": (300, 60),
        "danger": (30, 60),
    },
    "default": {
        "general": (300, 60),
        "danger": (30, 60),
    },
}


def get_whitelist() -> dict:
    return RateLimitWhitelistService.get_cached()


def is_whitelisted_ip(ip: str) -> bool:
    whitelist = get_whitelist()
    return ip in whitelist.get("ips", [])


def is_whitelisted_role(role: str | None) -> bool:
    if not role:
        return False

    whitelist = get_whitelist()
    return role in whitelist.get("roles", [])


def get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()

    if request.client:
        return request.client.host

    return "unknown"


def get_token_payload(request: Request) -> dict | None:
    auth_header = request.headers.get("authorization", "")
    if not auth_header.lower().startswith("bearer "):
        return None

    token = auth_header.split(" ", 1)[1]
    return decode_token(token)


def get_role_limits(role: str | None, group: str) -> tuple[int, int]:
    role_config = RATE_LIMITS_BY_ROLE.get(role or "default")
    if not role_config:
        role_config = RATE_LIMITS_BY_ROLE["default"]

    return role_config.get(group, RATE_LIMITS_BY_ROLE["default"][group])


def check_rate_limit(
    key: str,
    limit: int,
    window_seconds: int,
    ip: str | None = None,
    reason: str = "limit_exceeded",
) -> None:
    current = valkey_client.incr(key)

    if current == 1:
        valkey_client.expire(key, window_seconds)

    if current > limit:
        ttl = valkey_client.ttl(key)
        if ip:
            register_abuse(
                ip=ip,
                reason=reason,
                metadata={
                    "key": key,
                    "limit": limit,
                    "current": current,
                    "window_seconds": window_seconds,
                    "retry_after_seconds": ttl,
                },
            )
        audit_event(
            action="RATE_LIMIT_TRIGGERED",
            entity_type="rate_limit",
            entity_name=key,
            metadata={
                "key": key,
                "current": current,
                "limit": limit,
                "window_seconds": window_seconds,
                "retry_after_seconds": ttl,
            },
        )
        incr_metric("rate_limited_total")
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "message": "Too many requests",
                "retry_after_seconds": ttl,
                "limit": limit,
                "window_seconds": window_seconds,
            },
        )


def rate_limit_by_ip(
    name: str,
    limit: int,
    window_seconds: int,
):
    def dependency(request: Request):
        ip = get_client_ip(request)
        if is_ip_banned(ip):
            audit_event(
                action="RATE_LIMIT_BANNED_REQUEST",
                entity_type="rate_limit",
                entity_name=ip,
                metadata={
                    "ip": ip,
                    "name": name,
                },
            )

            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "message": "IP temporarily banned",
                    "retry_after_seconds": valkey_client.ttl(get_ban_key(ip)),
                },
            )

        if is_whitelisted_ip(ip):
            return

        ua_hash = get_user_agent_hash(request)
        key = valkey_key("rate", "ip", name, ip, ua_hash)
        
        check_rate_limit(
            key,
            limit,
            window_seconds,
            ip=ip,
            reason=name,
        )

    return dependency


def rate_limit_by_user(
    name: str,
    group: str = "danger",
):
    def dependency(request: Request):
        ip = get_client_ip(request)

        if is_ip_banned(ip):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "message": "IP temporarily banned",
                    "retry_after_seconds": valkey_client.ttl(get_ban_key(ip)),
                },
            )

        if is_whitelisted_ip(ip):
            return

        payload = get_token_payload(request)
        ua_hash = get_user_agent_hash(request)

        user_id = payload.get("sub") if payload else None
        role = payload.get("role") if payload else None

        if is_whitelisted_role(role):
            return

        limit, window_seconds = get_role_limits(role, group)

        if user_id:
            key = valkey_key("rate", "user", name, user_id, ip, ua_hash)
        else:
            key = valkey_key("rate", "ip", name, ip, ua_hash)

        check_rate_limit(
            key,
            limit,
            window_seconds,
            ip=ip,
            reason=name,
        )

    return dependency


def _safe_int(value) -> int | None:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _rate_limit_key_kind(key: str) -> str:
    prefix = f"{settings.VALKEY_PREFIX}:rate:"
    suffix = key[len(prefix):] if key.startswith(prefix) else key
    head = suffix.split(":", 1)[0] if suffix else "unknown"
    if head == "ban":
        return "ban"
    if head == "abuse":
        return "abuse"
    if head in {"ip", "user", "burst"}:
        return "counter"
    return head or "unknown"


def list_rate_limit_keys() -> list[dict]:
    result = []

    for key in valkey_client.scan_iter(f"{settings.VALKEY_PREFIX}:rate:*"):
        value = valkey_client.get(key)
        ttl = valkey_client.ttl(key)
        numeric_value = _safe_int(value)
        kind = _rate_limit_key_kind(str(key))

        item = {
            "key": key,
            "kind": kind,
            "value": numeric_value if numeric_value is not None else value,
            "numeric_value": numeric_value,
            "raw_value": value,
            "ttl": ttl,
        }

        if kind == "ban":
            item["status"] = "banned"
            item["reason"] = value
        elif kind == "abuse":
            item["status"] = "abuse_tracking"
        elif numeric_value is None:
            item["status"] = "metadata"
        else:
            item["status"] = "active"

        result.append(item)

    return sorted(result, key=lambda item: item["key"])


def get_user_agent_hash(request: Request) -> str:
    user_agent = request.headers.get("user-agent", "unknown")
    return hashlib.sha256(user_agent.encode("utf-8")).hexdigest()[:12]


def get_ban_key(ip: str) -> str:
    return valkey_key("rate", "ban", ip)


def is_ip_banned(ip: str) -> bool:
    return bool(valkey_client.get(get_ban_key(ip)))


def register_abuse(ip: str, reason: str, metadata: dict | None = None) -> None:
    abuse_key = valkey_key("rate", "abuse", ip, reason)
    current = valkey_client.incr(abuse_key)

    if current == 1:
        valkey_client.expire(abuse_key, BAN_WINDOW_SECONDS)

    if current >= BAN_THRESHOLD:
        valkey_client.setex(get_ban_key(ip), BAN_SECONDS, reason)

        audit_event(
            action="RATE_LIMIT_IP_BANNED",
            entity_type="rate_limit",
            entity_name=ip,
            metadata={
                "ip": ip,
                "reason": reason,
                "ban_seconds": BAN_SECONDS,
                "abuse_count": current,
                **(metadata or {}),
            },
        )