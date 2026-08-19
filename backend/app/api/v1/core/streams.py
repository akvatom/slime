import json
from fastapi import APIRouter, Depends

from app.core.config import settings
from app.core.valkey import valkey_client
from app.core.valkey_streams import stream_key, xadd_json
from app.core.permissions import require_flag
from app.models.core.user import User

router = APIRouter(prefix="/streams", tags=["streams"])


STREAMS = [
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
        "description": "Core notification and alert delivery queue.",
    },
]


def _stream_by_name(name: str) -> dict | None:
    return next((item for item in STREAMS if item["name"] == name), None)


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


def read_dlq_messages(raw_key: str, limit: int = 50) -> list[dict]:
    key = stream_key(raw_key)
    dlq_key = f"{key}:dlq"

    try:
        rows = valkey_client.xrevrange(dlq_key, count=limit)
    except Exception:
        return []

    result = []

    for message_id, fields in rows:
        raw = fields.get("payload")

        if isinstance(raw, bytes):
            raw = raw.decode("utf-8")

        try:
            payload = json.loads(raw)
        except Exception:
            payload = {"raw": raw}

        result.append({
            "message_id": message_id,
            "payload": payload,
            "error": payload.get("_dlq", {}).get("error"),
            "failed_at": payload.get("_dlq", {}).get("failed_at"),
            "source_stream": payload.get("_dlq", {}).get("source_stream"),
            "source_message_id": payload.get("_dlq", {}).get("source_message_id"),
        })

    return result


def replay_dlq_message(raw_key: str, message_id: str) -> bool:
    key = stream_key(raw_key)
    dlq_key = f"{key}:dlq"

    rows = valkey_client.xrange(dlq_key, min=message_id, max=message_id)

    if not rows:
        return False

    _, fields = rows[0]
    raw = fields.get("payload")

    if isinstance(raw, bytes):
        raw = raw.decode("utf-8")

    try:
        payload = json.loads(raw)
    except Exception:
        return False

    payload.pop("_dlq", None)

    meta = payload.get("_meta") or {}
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

    return read_dlq_messages(definition["raw_key"], limit=limit)


@router.post("/{name}/dlq/{message_id}/replay")
def replay_stream_dlq_message(
    name: str,
    message_id: str,
    current_user: User = Depends(require_flag("streams_manage")),
):
    definition = _stream_by_name(name)

    if not definition:
        return {
            "detail": "Unknown stream",
            "replayed": False,
        }

    replayed = replay_dlq_message(definition["raw_key"], message_id)

    return {
        "detail": "DLQ message replayed" if replayed else "DLQ message not found",
        "replayed": replayed,
    }
