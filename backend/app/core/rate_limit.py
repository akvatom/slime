from __future__ import annotations

import asyncio
import hashlib
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from fastapi import HTTPException, Request, status

from app.core.audit import audit_event
from app.core.config import settings
from app.core.security import decode_token
from app.core.valkey import valkey_client
from app.core.valkey_keys import valkey_key
from app.modules.core.metrics import incr_metric
from app.services.core.rate_limit_whitelist_service import RateLimitWhitelistService



_RATE_LIMIT_EXECUTOR = ThreadPoolExecutor(
    max_workers=max(2, int(settings.RATE_LIMIT_IO_WORKERS)),
    thread_name_prefix="slime-rate-limit",
)
_rate_limit_state_lock = threading.Lock()
_rate_limit_active = 0
_rate_limit_submitted = 0
_rate_limit_completed = 0
_rate_limit_max_active = 0
_whitelist_cache_lock = threading.Lock()
_whitelist_cache_value: dict = {"ips": [], "roles": []}
_whitelist_cache_expires_at = 0.0


def _bearer_payload(auth_header: str | None) -> dict | None:
    value = str(auth_header or "")
    if not value.lower().startswith("bearer "):
        return None
    return decode_token(value.split(" ", 1)[1])


def _request_rate_limit_sync(*, path: str, ip: str, auth_header: str, user_agent: str) -> None:
    """Apply the normal request limiter entirely outside the ASGI event loop.

    Valkey is intentionally synchronous in the rest of the project. Under a
    high-rate transport webhook, running even tiny GET/INCR calls directly from
    BaseHTTPMiddleware serializes the one uvicorn event loop. Keep the exact
    existing limiter semantics but execute all Valkey round-trips on a dedicated
    I/O pool that is separate from FastAPI's sync endpoint worker pool.
    """

    global _rate_limit_active, _rate_limit_completed, _rate_limit_max_active
    with _rate_limit_state_lock:
        _rate_limit_active += 1
        _rate_limit_max_active = max(_rate_limit_max_active, _rate_limit_active)

    try:
        # Read the whitelist once for the whole decision instead of once for IP
        # and again for role. This is especially useful for the isolated load
        # role and normal trusted internal callers.
        whitelist = get_whitelist()
        if ip in whitelist.get("ips", []):
            return

        payload = _bearer_payload(auth_header)
        user_id = payload.get("sub") if payload else None
        role = payload.get("role") if payload else None

        if user_id:
            if role and role in whitelist.get("roles", []):
                return

            check_rate_limit(
                valkey_key("rate", "burst", "user", user_id, path),
                limit=settings.RATE_LIMIT_BURST_LIMIT,
                window_seconds=settings.RATE_LIMIT_BURST_WINDOW_SECONDS,
                ip=None,
                reason="burst_user",
            )
            limit, window_seconds = get_role_limits(role, "general")
            check_rate_limit(
                valkey_key("rate", "user", "general", user_id),
                limit=limit,
                window_seconds=window_seconds,
                ip=None,
                reason="general_user",
            )
            return

        if is_ip_banned(ip):
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "message": "IP temporarily banned",
                    "retry_after_seconds": valkey_client.ttl(get_ban_key(ip)),
                },
            )

        ua_hash = hashlib.sha256(str(user_agent or "unknown").encode("utf-8")).hexdigest()[:12]
        check_rate_limit(
            valkey_key("rate", "burst", "ip", ip, ua_hash, path),
            limit=settings.RATE_LIMIT_BURST_LIMIT,
            window_seconds=settings.RATE_LIMIT_BURST_WINDOW_SECONDS,
            ip=ip,
            reason="burst_anon",
        )
        check_rate_limit(
            valkey_key("rate", "ip", "general", ip),
            limit=settings.RATE_LIMIT_ANON_LIMIT,
            window_seconds=settings.RATE_LIMIT_ANON_WINDOW_SECONDS,
            ip=ip,
            reason="general_anon",
        )
    finally:
        with _rate_limit_state_lock:
            _rate_limit_active = max(0, _rate_limit_active - 1)
            _rate_limit_completed += 1


async def enforce_request_rate_limit(request: Request) -> None:
    """Async middleware boundary for the synchronous Valkey limiter.

    The constructor Telegram webhook has its own high-entropy path token plus
    Telegram's secret-token header validation in the route. Applying the
    generic anonymous-IP limiter here would cap legitimate Telegram bursts at
    the normal browser rate and defeat the inbound queue/backpressure design.
    Keep the webhook outside the generic limiter; invalid credentials are still
    rejected before anything is enqueued.
    """

    path = request.url.path
    if path.startswith("/api/v1/constructor/transports/telegram/webhook/"):
        return

    global _rate_limit_submitted
    with _rate_limit_state_lock:
        _rate_limit_submitted += 1

    # Snapshot ASGI request metadata before crossing the thread boundary.
    ip = get_client_ip(request)
    auth_header = request.headers.get("authorization", "")
    user_agent = request.headers.get("user-agent", "unknown")

    loop = asyncio.get_running_loop()
    await loop.run_in_executor(
        _RATE_LIMIT_EXECUTOR,
        lambda: _request_rate_limit_sync(
            path=path,
            ip=ip,
            auth_header=auth_header,
            user_agent=user_agent,
        ),
    )


def rate_limit_io_stats() -> dict[str, int]:
    with _rate_limit_state_lock:
        active = int(_rate_limit_active)
        submitted = int(_rate_limit_submitted)
        completed = int(_rate_limit_completed)
        max_active = int(_rate_limit_max_active)
    try:
        queued = int(_RATE_LIMIT_EXECUTOR._work_queue.qsize())  # diagnostic only
    except Exception:
        queued = -1
    return {
        "workers": max(2, int(settings.RATE_LIMIT_IO_WORKERS)),
        "active": active,
        "queued": queued,
        "submitted": submitted,
        "completed": completed,
        "max_active": max_active,
    }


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
    # Whitelist changes are rare, but this function is on every API request. A
    # one-second process-local snapshot removes a Valkey GET from the hot path
    # while keeping admin changes effectively immediate. The first stale caller
    # refreshes it from the canonical Valkey cache.
    global _whitelist_cache_value, _whitelist_cache_expires_at
    now = time.monotonic()
    with _whitelist_cache_lock:
        if now < _whitelist_cache_expires_at:
            return _whitelist_cache_value

    value = RateLimitWhitelistService.get_cached()
    normalized = {
        "ips": list(value.get("ips", []) or []),
        "roles": list(value.get("roles", []) or []),
    }
    with _whitelist_cache_lock:
        _whitelist_cache_value = normalized
        _whitelist_cache_expires_at = now + max(0.1, float(settings.RATE_LIMIT_WHITELIST_CACHE_SECONDS))
    return normalized


def is_whitelisted_ip(ip: str) -> bool:
    whitelist = get_whitelist()
    return ip in whitelist.get("ips", [])


def is_whitelisted_role(role: str | None) -> bool:
    if not role:
        return False

    whitelist = get_whitelist()
    return role in whitelist.get("roles", [])


def get_client_ip(request: Request) -> str:
    """Return the client address already resolved by the ASGI server.

    We intentionally do not parse X-Forwarded-For here. Uvicorn/its proxy
    middleware is the single trust boundary for forwarded headers. Parsing the
    raw header again in application code would let a directly reachable client
    spoof its address even when the proxy layer rejected that header.
    """

    if request.client and request.client.host:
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
        # Log the threshold crossing once per window instead of emitting an
        # audit event for every rejected retry. Metrics still count every 429,
        # while a noisy authenticated client cannot turn the audit pipeline into
        # a secondary load amplifier.
        if current == limit + 1:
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
    *,
    include_user_agent: bool = True,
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

        if include_user_agent:
            ua_hash = get_user_agent_hash(request)
            key = valkey_key("rate", "ip", name, ip, ua_hash)
        else:
            # Authentication endpoints must not let a caller reset the bucket by
            # rotating the fully client-controlled User-Agent header.
            key = valkey_key("rate", "ip", name, ip)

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
            # Authenticated users are isolated from one another. Do not include
            # NAT IP/User-Agent in the key and do not escalate a single user's
            # abuse into a ban for every coworker behind the same public IP.
            key = valkey_key("rate", "user", name, user_id)
            abuse_ip = None
        else:
            if is_ip_banned(ip):
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail={
                        "message": "IP temporarily banned",
                        "retry_after_seconds": valkey_client.ttl(get_ban_key(ip)),
                    },
                )
            key = valkey_key("rate", "ip", name, ip)
            abuse_ip = ip

        check_rate_limit(
            key,
            limit,
            window_seconds,
            ip=abuse_ip,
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
        valkey_client.expire(abuse_key, settings.RATE_LIMIT_BAN_WINDOW_SECONDS)

    if current >= settings.RATE_LIMIT_BAN_THRESHOLD:
        valkey_client.setex(get_ban_key(ip), settings.RATE_LIMIT_BAN_SECONDS, reason)

        audit_event(
            action="RATE_LIMIT_IP_BANNED",
            entity_type="rate_limit",
            entity_name=ip,
            metadata={
                "ip": ip,
                "reason": reason,
                "ban_seconds": settings.RATE_LIMIT_BAN_SECONDS,
                "abuse_count": current,
                **(metadata or {}),
            },
        )
