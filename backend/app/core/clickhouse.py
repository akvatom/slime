import clickhouse_connect
from functools import lru_cache
from threading import Lock

from app.core.config import settings


_clickhouse_close_lock = Lock()


@lru_cache(maxsize=1)
def get_clickhouse_client():
    """Return one reusable ClickHouse client per Python process.

    The client is shared by FastAPI request threads, so ClickHouse sessions are
    disabled. Creating a client for every request leaks connection resources
    and is also unnecessarily expensive.
    """
    return clickhouse_connect.get_client(
        host=settings.CLICKHOUSE_HOST,
        port=settings.CLICKHOUSE_PORT,
        username=settings.CLICKHOUSE_USER,
        password=settings.CLICKHOUSE_PASSWORD,
        database=settings.CLICKHOUSE_DB,
        autogenerate_session_id=False,
    )


def close_clickhouse_client() -> None:
    """Close and discard the process-wide ClickHouse client on shutdown."""
    with _clickhouse_close_lock:
        if get_clickhouse_client.cache_info().currsize == 0:
            return

        client = get_clickhouse_client()
        get_clickhouse_client.cache_clear()

        try:
            client.close()
        finally:
            close_connections = getattr(client, "close_connections", None)
            if callable(close_connections):
                close_connections()


def init_clickhouse_tables() -> None:
    client = get_clickhouse_client()

    client.command(
        """
        CREATE TABLE IF NOT EXISTS audit_request_logs
        (
            request_id String,
            created_at DateTime64(3),

            actor_user_id Nullable(UInt64),
            actor_username Nullable(String),

            method String,
            path String,
            query_string Nullable(String),

            status_code UInt16,
            duration_ms UInt32,

            ip_address Nullable(String),
            user_agent Nullable(String),

            error Nullable(String)
        )
        ENGINE = MergeTree
        TTL toDateTime(created_at) + INTERVAL 7 DAY
        ORDER BY (created_at, path)
        """
    )

    client.command(
        """
        CREATE TABLE IF NOT EXISTS audit_event_logs
        (
            request_id Nullable(String),
            created_at DateTime64(3),

            actor_user_id Nullable(UInt64),
            actor_username Nullable(String),
            actor_role Nullable(String),

            action String,
            entity_type Nullable(String),
            entity_id Nullable(String),
            entity_name Nullable(String),

            old_data Nullable(String),
            new_data Nullable(String),
            metadata_json Nullable(String),

            ip_address Nullable(String),
            user_agent Nullable(String)
        )
        ENGINE = MergeTree
        TTL toDateTime(created_at) + INTERVAL 30 DAY
        ORDER BY (created_at, action)
        """
    )
    
    client.command(
        """
        CREATE TABLE IF NOT EXISTS app_metrics
        (
            created_at DateTime64(3),
            name String,
            value UInt64,
            tags_json Nullable(String)
        )
        ENGINE = MergeTree
        TTL toDateTime(created_at) + INTERVAL 30 DAY
        ORDER BY (created_at, name)
        """
    )
