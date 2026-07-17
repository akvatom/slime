from datetime import UTC, datetime, timedelta

from app.core.clickhouse import get_clickhouse_client
from app.core.config import settings
from app.core.valkey_streams import stream_key, xadd_json
from app.modules.core.metrics_queue import enqueue_metric


def now_utc() -> datetime:
    return datetime.now(UTC)

def emit_metric(payload: dict) -> None:
    if settings.METRICS_TRANSPORT == "valkey_stream":
        xadd_json(
            stream_key(settings.VALKEY_STREAM_METRICS_KEY),
            payload,
            max_len=settings.VALKEY_STREAM_METRICS_MAX_LEN,
        )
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