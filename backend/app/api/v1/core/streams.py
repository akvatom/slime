import json
from fastapi import APIRouter, Depends, HTTPException

from app.core.config import settings
from app.core.valkey import valkey_client
from app.core.valkey_keys import valkey_key
from app.core.valkey_streams import stream_key, xadd_json
from app.core.permissions import require_flag
from app.models.core.user import User
from app.modules.selection import is_module_enabled

router = APIRouter(prefix="/streams", tags=["streams"])


STREAMS = [
    {
        "name": "audit",
        "title": "Audit events",
        "raw_key": settings.VALKEY_STREAM_AUDIT_KEY,
        "group": settings.VALKEY_STREAM_AUDIT_GROUP,
        "module": "audit",
        "kind": "audit",
        "description": "Request/event audit pipeline to ClickHouse and audit websocket listeners.",
    },
    {
        "name": "metrics",
        "title": "Core metrics",
        "raw_key": settings.VALKEY_STREAM_METRICS_KEY,
        "group": settings.VALKEY_STREAM_METRICS_GROUP,
        "module": "core",
        "kind": "metrics",
        "description": "Core metric events and counters.",
    },
    {
        "name": "notifications",
        "title": "Notifications",
        "raw_key": settings.VALKEY_STREAM_NOTIFICATIONS_KEY,
        "group": settings.VALKEY_STREAM_NOTIFICATIONS_GROUP,
        "module": "core",
        "kind": "notifications",
        "description": "Notification/alert delivery queue for external channels and future site pushes.",
    },
    {
        "name": "constructor-runtime",
        "title": "Constructor runtime",
        "raw_key": settings.VALKEY_STREAM_CONSTRUCTOR_RUNTIME_KEY,
        "group": settings.VALKEY_STREAM_CONSTRUCTOR_RUNTIME_GROUP,
        "module": "constructor",
        "kind": "runtime",
        "description": "Inbound constructor runtime jobs accepted by transport webhooks.",
    },
    {
        "name": "telegram-inbound",
        "title": "Telegram inbound",
        "raw_key": settings.VALKEY_STREAM_TELEGRAM_INBOUND_KEY,
        "group": settings.VALKEY_STREAM_TELEGRAM_INBOUND_GROUP,
        "module": "transport_telegram",
        "kind": "transport",
        "transport": "telegram",
        "description": "Inbound Telegram webhook updates queued before Helpdesk/Constructor persistence.",
    },
    {
        "name": "telegram-transport",
        "title": "Telegram transport",
        "raw_key": settings.VALKEY_STREAM_TELEGRAM_TRANSPORT_KEY,
        "group": settings.VALKEY_STREAM_TELEGRAM_TRANSPORT_GROUP,
        "module": "transport_telegram",
        "kind": "transport",
        "transport": "telegram",
        "description": "Outbound Telegram Bot API jobs queued by constructor runtime and transport services.",
    },
]


STREAMS = [item for item in STREAMS if is_module_enabled(item["module"])]


def _stream_by_name(name: str) -> dict | None:
    return next((item for item in STREAMS if item["name"] == name), None)


def _decode_text(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return str(value)


def _decode_dlq_payload(fields: dict) -> dict:
    raw = fields.get("payload")
    raw = _decode_text(raw)
    try:
        payload = json.loads(raw)
    except Exception:
        payload = {"raw": raw}
    return payload if isinstance(payload, dict) else {"raw": payload}


def _nested_chat_id(payload: dict):
    telegram_payload = payload.get("payload")
    if isinstance(telegram_payload, dict) and telegram_payload.get("chat_id") not in (None, ""):
        return telegram_payload.get("chat_id")

    update = payload.get("update")
    if not isinstance(update, dict):
        return None

    for container_name in ("message", "edited_message", "channel_post", "edited_channel_post"):
        container = update.get(container_name)
        if isinstance(container, dict):
            chat = container.get("chat")
            if isinstance(chat, dict) and chat.get("id") not in (None, ""):
                return chat.get("id")

    callback = update.get("callback_query")
    if isinstance(callback, dict):
        message = callback.get("message")
        if isinstance(message, dict):
            chat = message.get("chat")
            if isinstance(chat, dict) and chat.get("id") not in (None, ""):
                return chat.get("id")
        sender = callback.get("from")
        if isinstance(sender, dict) and sender.get("id") not in (None, ""):
            return sender.get("id")

    return None


def _delivery_state(payload: dict) -> str | None:
    delivery_id = payload.get("_delivery_id")
    if not delivery_id:
        return None
    try:
        return _decode_text(
            valkey_client.get(
                valkey_key("transport", "telegram", "delivery", str(delivery_id))
            )
        )
    except Exception:
        return None


def _replay_policy(stream_name: str, payload: dict, *, delivery_state: str | None) -> dict:
    dlq = payload.get("_dlq") if isinstance(payload.get("_dlq"), dict) else {}
    error = str(dlq.get("error") or "")
    lowered = error.lower()

    unsafe_reason = None
    if stream_name == "telegram-transport":
        if delivery_state in {"sending", "uncertain"}:
            unsafe_reason = (
                "Telegram delivery may already have been accepted; replay can duplicate the side effect."
            )
        elif "outcome is uncertain" in lowered or "unknown outcome" in lowered:
            unsafe_reason = (
                "Telegram delivery outcome is unknown; replay can duplicate the side effect."
            )
        elif "legacy pending telegram delivery" in lowered:
            unsafe_reason = (
                "Legacy pending delivery has no trustworthy delivery state; replay can duplicate the side effect."
            )

    if stream_name == "constructor-runtime" and (
        "unsafe to replay" in lowered or "legacy pending constructor job" in lowered
    ):
        unsafe_reason = (
            "Legacy constructor job may already have emitted side effects; replay is not automatically safe."
        )

    if unsafe_reason:
        return {
            "mode": "unsafe",
            "automatic": False,
            "force_allowed": True,
            "reason": unsafe_reason,
        }

    return {
        "mode": "safe",
        "automatic": True,
        "force_allowed": False,
        "reason": "The recorded failure is safe to place back on the source stream.",
    }


def _dlq_context(payload: dict, *, delivery_state: str | None) -> dict:
    meta = payload.get("_meta") if isinstance(payload.get("_meta"), dict) else {}
    return {
        "type": payload.get("type"),
        "flow_id": payload.get("flow_id"),
        "node_id": payload.get("node_id"),
        "chat_id": _nested_chat_id(payload),
        "method": payload.get("method"),
        "use_draft": payload.get("use_draft"),
        "execution_id": payload.get("_execution_id"),
        "delivery_id": payload.get("_delivery_id"),
        "delivery_state": delivery_state,
        "idempotency_key": payload.get("_idempotency_key"),
        "retries": int(meta.get("retries", 0) or 0),
        "queued_at": payload.get("queued_at"),
    }


def _serialize_dlq_item(stream_name: str, message_id, fields: dict) -> dict:
    payload = _decode_dlq_payload(fields)
    dlq = payload.get("_dlq") if isinstance(payload.get("_dlq"), dict) else {}
    delivery_state = _delivery_state(payload)
    return {
        "message_id": _decode_text(message_id),
        "payload": payload,
        "error": dlq.get("error"),
        "failed_at": dlq.get("failed_at"),
        "source_stream": dlq.get("source_stream"),
        "source_message_id": dlq.get("source_message_id"),
        "context": _dlq_context(payload, delivery_state=delivery_state),
        "replay_policy": _replay_policy(
            stream_name,
            payload,
            delivery_state=delivery_state,
        ),
    }


def read_stream_info(definition: dict) -> dict:
    key = stream_key(definition["raw_key"])
    dlq_key = f"{key}:dlq"

    info = {
        "name": definition["name"],
        "title": definition.get("title") or definition["name"],
        "module": definition.get("module"),
        "kind": definition.get("kind"),
        "transport": definition.get("transport"),
        "description": definition.get("description"),
        "key": key,
        "raw_key": definition["raw_key"],
        "length": 0,
        "dlq_key": dlq_key,
        "dlq_length": 0,
        "groups": [],
    }

    try:
        info["length"] = valkey_client.xlen(key)
    except Exception:
        info["length"] = 0

    try:
        info["dlq_length"] = valkey_client.xlen(dlq_key)
    except Exception:
        info["dlq_length"] = 0

    try:
        groups = valkey_client.xinfo_groups(key)
        info["groups"] = [
            {
                "name": item.get("name"),
                "consumers": item.get("consumers"),
                "pending": item.get("pending"),
                "last_delivered_id": item.get("last-delivered-id"),
                "entries_read": item.get("entries-read"),
                "lag": item.get("lag"),
            }
            for item in groups
        ]
    except Exception:
        info["groups"] = []

    return info


def ack_pending_for_stream(raw_key: str, group: str, limit: int = 1000) -> int:
    key = stream_key(raw_key)

    try:
        rows = valkey_client.xpending_range(
            name=key,
            groupname=group,
            min="-",
            max="+",
            count=limit,
        )
    except Exception:
        return 0

    count = 0

    for row in rows:
        message_id = row.get("message_id")

        if message_id:
            valkey_client.xack(key, group, message_id)
            count += 1

    return count


def read_dlq_messages(raw_key: str, stream_name: str, limit: int = 50) -> list[dict]:
    key = stream_key(raw_key)
    dlq_key = f"{key}:dlq"

    try:
        rows = valkey_client.xrevrange(dlq_key, count=max(1, min(int(limit), 200)))
    except Exception:
        return []

    return [
        _serialize_dlq_item(stream_name, message_id, fields)
        for message_id, fields in rows
    ]


def read_dlq_page(
    raw_key: str,
    stream_name: str,
    *,
    limit: int = 25,
    before: str | None = None,
) -> dict:
    key = stream_key(raw_key)
    dlq_key = f"{key}:dlq"
    page_size = max(1, min(int(limit), 100))
    max_id = f"({before}" if before else "+"

    try:
        total = int(valkey_client.xlen(dlq_key) or 0)
        rows = valkey_client.xrevrange(
            dlq_key,
            max=max_id,
            min="-",
            count=page_size + 1,
        )
    except Exception:
        return {
            "items": [],
            "total": 0,
            "next_before": None,
        }

    has_more = len(rows) > page_size
    page_rows = rows[:page_size]
    items = [
        _serialize_dlq_item(stream_name, message_id, fields)
        for message_id, fields in page_rows
    ]
    next_before = items[-1]["message_id"] if has_more and items else None

    return {
        "items": items,
        "total": total,
        "next_before": next_before,
    }


def _read_dlq_item(raw_key: str, stream_name: str, message_id: str) -> dict | None:
    key = stream_key(raw_key)
    dlq_key = f"{key}:dlq"
    try:
        rows = valkey_client.xrange(dlq_key, min=message_id, max=message_id)
    except Exception:
        return None
    if not rows:
        return None
    row_message_id, fields = rows[0]
    return _serialize_dlq_item(stream_name, row_message_id, fields)


def replay_dlq_message(raw_key: str, message_id: str) -> bool:
    key = stream_key(raw_key)
    dlq_key = f"{key}:dlq"

    rows = valkey_client.xrange(dlq_key, min=message_id, max=message_id)

    if not rows:
        return False

    _, fields = rows[0]
    payload = _decode_dlq_payload(fields)
    payload.pop("_dlq", None)

    meta = payload.get("_meta") if isinstance(payload.get("_meta"), dict) else {}
    payload["_meta"] = {
        **meta,
        "replayed_from_dlq": True,
        "replayed_dlq_message_id": message_id,
    }

    xadd_json(
        key,
        payload,
        max_len=settings.VALKEY_STREAM_DLQ_MAX_LEN,
    )

    valkey_client.xdel(dlq_key, message_id)

    return True


@router.get("")
def list_streams(
    current_user: User = Depends(require_flag("streams_view")),
):
    return [read_stream_info(definition) for definition in STREAMS]


@router.delete("/{name}/dlq")
def clear_stream_dlq(
    name: str,
    current_user: User = Depends(require_flag("streams_manage")),
):
    definition = _stream_by_name(name)

    if not definition:
        return {"detail": "Unknown stream", "deleted": 0}

    key = stream_key(definition["raw_key"])
    dlq_key = f"{key}:dlq"

    deleted = valkey_client.delete(dlq_key)

    return {
        "detail": "DLQ cleared",
        "deleted": deleted,
    }


@router.delete("/{name}/pending")
def clear_stream_pending(
    name: str,
    current_user: User = Depends(require_flag("streams_manage")),
):
    definition = _stream_by_name(name)

    if not definition:
        return {
            "detail": "Unknown stream",
            "acked": 0,
        }

    group = definition.get("group")

    if not group:
        return {
            "detail": "Unknown group",
            "acked": 0,
        }

    acked = ack_pending_for_stream(definition["raw_key"], group)

    return {
        "detail": "Pending messages acknowledged",
        "acked": acked,
    }


@router.get("/{name}/dlq")
def get_stream_dlq(
    name: str,
    limit: int = 50,
    current_user: User = Depends(require_flag("streams_view")),
):
    definition = _stream_by_name(name)

    if not definition:
        return []

    return read_dlq_messages(
        definition["raw_key"],
        definition["name"],
        limit=limit,
    )


@router.get("/{name}/dlq-page")
def get_stream_dlq_page(
    name: str,
    limit: int = 25,
    before: str | None = None,
    current_user: User = Depends(require_flag("streams_view")),
):
    definition = _stream_by_name(name)

    if not definition:
        return {
            "items": [],
            "total": 0,
            "next_before": None,
        }

    return read_dlq_page(
        definition["raw_key"],
        definition["name"],
        limit=limit,
        before=before,
    )


@router.post("/{name}/dlq/{message_id}/replay")
def replay_stream_dlq_message(
    name: str,
    message_id: str,
    force: bool = False,
    current_user: User = Depends(require_flag("streams_manage")),
):
    definition = _stream_by_name(name)

    if not definition:
        return {
            "detail": "Unknown stream",
            "replayed": False,
        }

    item = _read_dlq_item(definition["raw_key"], definition["name"], message_id)
    if item is None:
        return {
            "detail": "DLQ message not found",
            "replayed": False,
        }

    policy = item.get("replay_policy") or {}
    if policy.get("mode") == "unsafe" and not force:
        raise HTTPException(
            status_code=409,
            detail={
                "message": "DLQ replay requires explicit force because the side effect may already have happened.",
                "reason": policy.get("reason"),
                "replay_policy": policy,
            },
        )

    replayed = replay_dlq_message(definition["raw_key"], message_id)

    return {
        "detail": "DLQ message replayed" if replayed else "DLQ message not found",
        "replayed": replayed,
        "forced": bool(force and policy.get("mode") == "unsafe"),
    }
