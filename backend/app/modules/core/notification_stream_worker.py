from __future__ import annotations

import asyncio
import logging

from app.modules.core.alert_senders import send_alert_to_channel
from app.core.db import SessionLocal
from app.models.core.telegram_account import TelegramAccount
from app.services.core.telegram_bot_service import TelegramBotService
from app.services.core.telegram_sender import TelegramSender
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


def _send_system_telegram_user(target: dict, body: dict) -> None:
    user_id = target.get("user_id")
    text = (body.get("text") or "").strip()
    if not user_id or not text:
        return

    db = SessionLocal()
    try:
        account = (
            db.query(TelegramAccount)
            .filter(
                TelegramAccount.user_id == int(user_id),
                TelegramAccount.is_verified.is_(True),
                TelegramAccount.telegram_user_id.isnot(None),
            )
            .first()
        )
        if not account or not account.telegram_user_id:
            return

        service = TelegramBotService(db)
        settings_row = service.get_settings_row()
        if not settings_row.enabled:
            return
        bot_token = service.get_bot_token(settings_row)
        if not bot_token:
            return

        result = TelegramSender.send_message(
            chat_id=str(account.telegram_user_id),
            text=text,
            bot_token=bot_token,
        )
        if isinstance(result, dict) and result.get("ok") is False:
            logger.warning(
                "system_telegram_user_delivery_failed user_id=%s error=%s",
                user_id,
                result.get("description") or result,
            )
    finally:
        db.close()


notification_stream_worker_task: asyncio.Task | None = None


def handle_notification(payload: dict) -> None:
    channel = payload.get("channel")
    target = payload.get("target") or {}
    body = payload.get("payload") or {}

    if channel == "system_telegram_user":
        _send_system_telegram_user(target, body)
        return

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
    # channel == "telegram_webapp"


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
