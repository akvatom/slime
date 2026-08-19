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

def emit_system_telegram_user_notification(
    user_id: int,
    text: str,
    metadata: dict[str, Any] | None = None,
) -> str | None:
    """Queue a message to a user's linked account in the system Telegram bot.

    The bot token is intentionally resolved by notification-worker at delivery
    time, so secrets never enter the Valkey stream payload.
    """
    return emit_notification(
        channel="system_telegram_user",
        notification_type="system_telegram_user_message",
        target={"user_id": int(user_id)},
        payload={"text": text},
        metadata=metadata or {},
    )
