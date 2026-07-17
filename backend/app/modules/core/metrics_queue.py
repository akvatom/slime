import asyncio
from datetime import UTC, datetime
from typing import Any

from app.core.clickhouse import get_clickhouse_client


metrics_queue: asyncio.Queue[dict[str, Any]] | None = None
metrics_worker_task: asyncio.Task | None = None

BATCH_SIZE = 200
FLUSH_INTERVAL_SECONDS = 1.0


def get_metrics_queue() -> asyncio.Queue[dict[str, Any]]:
    global metrics_queue

    if metrics_queue is None:
        metrics_queue = asyncio.Queue(maxsize=20_000)

    return metrics_queue


def enqueue_metric(
    name: str,
    value: int = 1,
    tags: dict | None = None,
) -> None:
    queue = get_metrics_queue()

    try:
        queue.put_nowait({
            "created_at": datetime.now(UTC),
            "name": name,
            "value": value,
            "tags": tags,
        })
    except asyncio.QueueFull:
        # Метрики не должны ломать API.
        pass


async def flush_metrics_batch(batch: list[dict[str, Any]]) -> None:
    if not batch:
        return

    def write_batch():
        import json

        client = get_clickhouse_client()

        rows = [
            [
                item["created_at"],
                item["name"],
                item["value"],
                json.dumps(item["tags"], ensure_ascii=False) if item.get("tags") else None,
            ]
            for item in batch
        ]

        client.insert(
            "app_metrics",
            rows,
            column_names=[
                "created_at",
                "name",
                "value",
                "tags_json",
            ],
        )

    await asyncio.to_thread(write_batch)


async def metrics_worker() -> None:
    queue = get_metrics_queue()
    batch: list[dict[str, Any]] = []

    while True:
        try:
            item = await asyncio.wait_for(
                queue.get(),
                timeout=FLUSH_INTERVAL_SECONDS,
            )

            batch.append(item)
            queue.task_done()

            if len(batch) >= BATCH_SIZE:
                await flush_metrics_batch(batch)
                batch = []

        except asyncio.TimeoutError:
            if batch:
                await flush_metrics_batch(batch)
                batch = []


async def start_metrics_worker() -> None:
    global metrics_worker_task

    if metrics_worker_task is None or metrics_worker_task.done():
        metrics_worker_task = asyncio.create_task(metrics_worker())


async def stop_metrics_worker() -> None:
    global metrics_worker_task

    if metrics_worker_task:
        metrics_worker_task.cancel()

        try:
            await metrics_worker_task
        except asyncio.CancelledError:
            pass