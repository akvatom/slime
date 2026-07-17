from __future__ import annotations

import asyncio
import logging

from app.modules.core.alert_senders import send_alert_to_channel
from app.core.config import settings
from app.core.valkey_resilience import TRANSIENT_VALKEY_ERRORS, valkey_retry_delay
from app.core.valkey_streams import (
    ack,
    ensure_group,
    read_group_json,
    stream_key,
    retry_or_dlq,
)


logger = logging.getLogger(__name__)

notification_stream_worker_task: asyncio.Task | None = None


def handle_notification(payload: dict) -> None:
    channel = payload.get("channel")
    target = payload.get("target") or {}
    body = payload.get("payload") or {}

    if channel == "telegram":
        send_alert_to_channel(
            "telegram",
            target,
            body.get("text", ""),
        )
        return

    if channel in {"discord", "slack"}:
        send_alert_to_channel(
            channel,
            target,
            body.get("text", ""),
        )
        return

    # Future:
    # channel == "websocket"
    # channel == "email"


async def notification_stream_worker() -> None:
    stream = stream_key(settings.VALKEY_STREAM_NOTIFICATIONS_KEY)
    group = settings.VALKEY_STREAM_NOTIFICATIONS_GROUP
    consumer = settings.VALKEY_STREAM_NOTIFICATIONS_CONSUMER
    valkey_attempt = 0

    while True:
        try:
            await asyncio.to_thread(ensure_group, stream, group)
            break
        except TRANSIENT_VALKEY_ERRORS as exc:
            delay = valkey_retry_delay(valkey_attempt)
            valkey_attempt += 1
            logger.warning("notification_stream_group_unavailable retry_in=%.2fs error=%s", delay, exc)
            await asyncio.sleep(delay)

    valkey_attempt = 0
    while True:
        try:
            rows = await asyncio.to_thread(
                read_group_json,
                stream,
                group,
                consumer,
                settings.VALKEY_STREAM_NOTIFICATIONS_BATCH_SIZE,
                settings.VALKEY_STREAM_NOTIFICATIONS_BLOCK_MS,
            )
            valkey_attempt = 0
        except asyncio.CancelledError:
            raise
        except TRANSIENT_VALKEY_ERRORS as exc:
            delay = valkey_retry_delay(valkey_attempt)
            valkey_attempt += 1
            logger.warning("notification_stream_valkey_disconnected retry_in=%.2fs error=%s", delay, exc)
            await asyncio.sleep(delay)
            continue

        for message_id, payload in rows:
            try:
                await asyncio.to_thread(handle_notification, payload)
                await asyncio.to_thread(ack, stream, group, message_id)
            except TRANSIENT_VALKEY_ERRORS as exc:
                logger.warning("notification_stream_ack_or_retry_deferred message_id=%s error=%s", message_id, exc)
            except Exception as exc:
                try:
                    await asyncio.to_thread(
                        retry_or_dlq,
                        stream,
                        group,
                        message_id,
                        payload,
                        exc,
                        settings.VALKEY_STREAM_MAX_RETRIES,
                        settings.VALKEY_STREAM_DLQ_MAX_LEN,
                    )
                except TRANSIENT_VALKEY_ERRORS as valkey_exc:
                    logger.warning("notification_stream_retry_deferred message_id=%s error=%s", message_id, valkey_exc)


async def start_notification_stream_worker() -> None:
    global notification_stream_worker_task

    if settings.NOTIFICATIONS_TRANSPORT != "valkey_stream":
        return

    if notification_stream_worker_task is None or notification_stream_worker_task.done():
        notification_stream_worker_task = asyncio.create_task(notification_stream_worker())


async def stop_notification_stream_worker() -> None:
    global notification_stream_worker_task

    if notification_stream_worker_task:
        notification_stream_worker_task.cancel()

        try:
            await notification_stream_worker_task
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("notification_stream_worker_stop_ignored error=%s", exc)
