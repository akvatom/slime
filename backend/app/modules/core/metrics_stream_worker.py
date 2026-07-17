from __future__ import annotations

import asyncio
import logging

from app.core.config import settings
from app.modules.core.metrics_queue import enqueue_metric
from app.core.valkey_resilience import TRANSIENT_VALKEY_ERRORS, valkey_retry_delay
from app.core.valkey_streams import (
    ack,
    ensure_group,
    read_group_json,
    stream_key,
    retry_or_dlq,
)


logger = logging.getLogger(__name__)

metrics_stream_worker_task: asyncio.Task | None = None


async def metrics_stream_worker() -> None:
    stream = stream_key(settings.VALKEY_STREAM_METRICS_KEY)
    group = settings.VALKEY_STREAM_METRICS_GROUP
    consumer = settings.VALKEY_STREAM_METRICS_CONSUMER
    valkey_attempt = 0

    while True:
        try:
            await asyncio.to_thread(ensure_group, stream, group)
            break
        except TRANSIENT_VALKEY_ERRORS as exc:
            delay = valkey_retry_delay(valkey_attempt)
            valkey_attempt += 1
            logger.warning("metrics_stream_group_unavailable retry_in=%.2fs error=%s", delay, exc)
            await asyncio.sleep(delay)

    valkey_attempt = 0
    while True:
        try:
            rows = await asyncio.to_thread(
                read_group_json,
                stream,
                group,
                consumer,
                settings.VALKEY_STREAM_METRICS_BATCH_SIZE,
                settings.VALKEY_STREAM_METRICS_BLOCK_MS,
            )
            valkey_attempt = 0
        except asyncio.CancelledError:
            raise
        except TRANSIENT_VALKEY_ERRORS as exc:
            delay = valkey_retry_delay(valkey_attempt)
            valkey_attempt += 1
            logger.warning("metrics_stream_valkey_disconnected retry_in=%.2fs error=%s", delay, exc)
            await asyncio.sleep(delay)
            continue

        for message_id, payload in rows:
            try:
                enqueue_metric(
                    name=payload["name"],
                    value=payload.get("value", 1),
                    tags=payload.get("tags") or {},
                )
                await asyncio.to_thread(ack, stream, group, message_id)
            except TRANSIENT_VALKEY_ERRORS as exc:
                logger.warning("metrics_stream_ack_or_retry_deferred message_id=%s error=%s", message_id, exc)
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
                    logger.warning("metrics_stream_retry_deferred message_id=%s error=%s", message_id, valkey_exc)


async def start_metrics_stream_worker() -> None:
    global metrics_stream_worker_task

    if settings.METRICS_TRANSPORT != "valkey_stream":
        return

    if metrics_stream_worker_task is None or metrics_stream_worker_task.done():
        metrics_stream_worker_task = asyncio.create_task(metrics_stream_worker())


async def stop_metrics_stream_worker() -> None:
    global metrics_stream_worker_task

    if metrics_stream_worker_task:
        metrics_stream_worker_task.cancel()

        try:
            await metrics_stream_worker_task
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            logger.warning("metrics_stream_worker_stop_ignored error=%s", exc)
