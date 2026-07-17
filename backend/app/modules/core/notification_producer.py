from typing import Any

from app.core.config import settings
from app.core.valkey_streams import stream_key, xadd_json


def emit_notification(
    channel: str,
    notification_type: str,
    payload: dict[str, Any],
    target: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
) -> str | None:
    message = {
        "channel": channel,
        "type": notification_type,
        "target": target or {},
        "payload": payload,
        "metadata": metadata or {},
    }

    if settings.NOTIFICATIONS_TRANSPORT != "valkey_stream":
        return None

    return xadd_json(
        stream_key(settings.VALKEY_STREAM_NOTIFICATIONS_KEY),
        message,
        max_len=settings.VALKEY_STREAM_NOTIFICATIONS_MAX_LEN,
    )