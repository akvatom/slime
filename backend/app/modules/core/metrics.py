from datetime import UTC, datetime, timedelta

from app.core.clickhouse import get_clickhouse_client
from app.core.config import settings
from app.core.valkey_stream_buffer import BufferedValkeyStreamWriter
from app.core.valkey_streams import stream_key
from app.modules.core.metrics_queue import enqueue_metric


_metrics_stream_writer = BufferedValkeyStreamWriter(
    name="metrics",
    stream=stream_key(settings.VALKEY_STREAM_METRICS_KEY),
    max_len=settings.VALKEY_STREAM_METRICS_MAX_LEN,
    queue_size=settings.VALKEY_STREAM_PRODUCER_QUEUE_SIZE,
    batch_size=max(1, settings.VALKEY_STREAM_METRICS_BATCH_SIZE),
    flush_ms=settings.VALKEY_STREAM_PRODUCER_FLUSH_MS,
)


def now_utc() -> datetime:
    return datetime.now(UTC)


def emit_metric(payload: dict) -> None:
    if settings.METRICS_TRANSPORT == "valkey_stream":
        # Never perform synchronous Valkey network I/O on the ASGI event loop.
        # The background producer batches metrics into XADD pipelines.
        _metrics_stream_writer.enqueue(payload)
        return

    enqueue_metric(
        name=payload["name"],
        value=payload.get("value", 1),
        tags=payload.get("tags") or {},
    )


def incr_metric(
    name: str,
    value: int = 1,
    tags: dict | None = None,
) -> None:
    emit_metric({
        "name": name,
        "value": value,
        "tags": tags or {},
    })


def get_metric_series(name: str, minutes: int = 60) -> list[dict]:
    client = get_clickhouse_client()

    query = """
        SELECT
            toStartOfMinute(created_at) AS bucket,
            sum(value) AS total
        FROM app_metrics
        WHERE name = {name:String}
          AND created_at >= now() - INTERVAL {minutes:UInt32} MINUTE
        GROUP BY bucket
        ORDER BY bucket ASC
    """

    result = client.query(
        query,
        parameters={
            "name": name,
            "minutes": minutes,
        },
    )

    by_time = {
        row[0].replace(second=0, microsecond=0): int(row[1])
        for row in result.result_rows
    }

    now = now_utc().replace(second=0, microsecond=0)
    output = []

    for i in range(minutes - 1, -1, -1):
        dt = now - timedelta(minutes=i)

        output.append({
            "time": dt.isoformat(),
            "value": by_time.get(dt.replace(tzinfo=None), 0),
        })

    return output


def get_metric_series_many(names: list[str], minutes: int = 60) -> dict[str, list[dict]]:
    """Read several metric series in one query, with a common minute grid."""
    names = list(dict.fromkeys(names))
    if not names:
        return {}
    client = get_clickhouse_client()
    result = client.query(
        """
        SELECT
            name,
            toStartOfMinute(created_at) AS bucket,
            sum(value) AS total
        FROM app_metrics
        WHERE name IN {names:Array(String)}
          AND created_at >= now() - INTERVAL {minutes:UInt32} MINUTE
        GROUP BY name, bucket
        ORDER BY name ASC, bucket ASC
        """,
        parameters={"names": names, "minutes": minutes},
    )
    by_name: dict[str, dict] = {name: {} for name in names}
    for name, bucket, total in result.result_rows:
        by_name[name][bucket.replace(second=0, microsecond=0)] = int(total)

    now = now_utc().replace(second=0, microsecond=0)
    output: dict[str, list[dict]] = {}
    for name, by_time in by_name.items():
        output[name] = []
        for i in range(minutes - 1, -1, -1):
            dt = now - timedelta(minutes=i)
            output[name].append({
                "time": dt.isoformat(),
                "value": by_time.get(dt.replace(tzinfo=None), 0),
            })
    return output
