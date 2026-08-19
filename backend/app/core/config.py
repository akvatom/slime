from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # App
    APP_NAME: str = "Slime API"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True
    ENVIRONMENT: str = "development"

    # Frontend / CORS
    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = (
        "http://localhost:5173,"
        "http://127.0.0.1:5173,"
        "http://localhost:3000,"
        "http://127.0.0.1:3000"
    )

    # PostgreSQL
    POSTGRES_HOST: str = "db"
    POSTGRES_PORT: int = 5432
    POSTGRES_DB: str = "slime"
    POSTGRES_USER: str = "postgres"
    POSTGRES_PASSWORD: str = "postgres"
    POSTGRES_PASSWORD_FILE: str | None = None
    DB_POOL_SIZE: int = 5
    DB_MAX_OVERFLOW: int = 10
    DB_POOL_TIMEOUT_SECONDS: float = 2.0
    DB_POOL_RECYCLE_SECONDS: int = 1800

    # Valkey
    VALKEY_URL: str = "valkey://valkey:6379/0"
    VALKEY_PREFIX: str = "slime"

    # Modules
    # Comma-separated module list. Empty or "*" means all discovered modules.
    # Core is always enabled because it contains auth/health/platform routes.
    SLIME_ENABLED_MODULES: str | None = None

    # JWT / Auth
    SECRET_KEY: str = "change-this-secret-key"
    SECRET_KEY_FILE: str | None = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_MINUTES: int = 43200
    SESSION_ACTIVITY_TOUCH_INTERVAL_SECONDS: int = 30

    # ClickHouse
    CLICKHOUSE_HOST: str = "clickhouse"
    CLICKHOUSE_PORT: int = 8123
    CLICKHOUSE_DB: str = "slime_audit"
    CLICKHOUSE_USER: str = "slime"
    CLICKHOUSE_PASSWORD: str = "slime_password"
    CLICKHOUSE_PASSWORD_FILE: str | None = None

    # ClickHouse TTL
    AUDIT_REQUEST_LOG_TTL_DAYS: int = 7
    AUDIT_EVENT_LOG_TTL_DAYS: int = 30
    METRICS_TTL_DAYS: int = 30

    # Audit queue
    AUDIT_QUEUE_MAX_SIZE: int = 10000
    AUDIT_BATCH_SIZE: int = 100
    AUDIT_FLUSH_INTERVAL_SECONDS: float = 1.0

    # Auth / rate limits
    AUTH_LOGIN_RATE_LIMIT: int = 20
    AUTH_LOGIN_RATE_WINDOW_SECONDS: int = 60

    # Metrics queue
    METRICS_QUEUE_MAX_SIZE: int = 20000
    METRICS_BATCH_SIZE: int = 200
    METRICS_FLUSH_INTERVAL_SECONDS: float = 1.0

    # Permissions / cache
    DEFAULT_CACHE_TTL_SECONDS: int = 300
    PERMISSIONS_CACHE_TTL_SECONDS: int = 900

    # Rate limit abuse / ban
    RATE_LIMIT_BAN_THRESHOLD: int = 10
    RATE_LIMIT_BAN_WINDOW_SECONDS: int = 300
    RATE_LIMIT_BAN_SECONDS: int = 900
    RATE_LIMIT_BURST_LIMIT: int = 30
    RATE_LIMIT_BURST_WINDOW_SECONDS: int = 10
    RATE_LIMIT_ANON_LIMIT: int = 120
    RATE_LIMIT_ANON_WINDOW_SECONDS: int = 60
    # Synchronous Valkey rate-limit I/O must never run on the uvicorn event loop.
    # A small dedicated executor isolates those network round-trips from both
    # ASGI liveness and FastAPI's normal sync-endpoint worker pool.
    RATE_LIMIT_IO_WORKERS: int = 16
    RATE_LIMIT_WHITELIST_CACHE_SECONDS: float = 1.0

    # Masking
    MASKING_MAX_STRING_LENGTH: int = 500
    MASKING_MAX_LIST_ITEMS: int = 50
    MASKING_MAX_DICT_KEYS: int = 80

    # Seed defaults
    SEED_ADMIN_USERNAME: str = "admin"
    SEED_ADMIN_PASSWORD: str = "admin123"
    SEED_ADMIN_FULL_NAME: str = "Administrator"
    SEED_DEFAULT_WHITELIST_IPS: str = "127.0.0.1,::1"

    # Trusted devices
    TRUSTED_DEVICE_COOKIE_NAME: str = "slime_trusted_device"
    TRUSTED_DEVICE_DAYS: int = 30
    TRUSTED_DEVICE_COOKIE_SECURE: bool = False
    TRUSTED_DEVICE_COOKIE_SAMESITE: str = "lax"

    # 2FA
    TWO_FACTOR_MAX_ATTEMPTS: int = 5
    TWO_FACTOR_ATTEMPTS_WINDOW_SECONDS: int = 300
    TWO_FACTOR_LOCK_SECONDS: int = 300
    TWO_FACTOR_ISSUER: str = "Slime"

    # Telegram
    TELEGRAM_BOT_TOKEN: str | None = None
    TELEGRAM_WEBHOOK_SECRET: str | None = None
    TELEGRAM_WEBHOOK_URL: str | None = None
    TELEGRAM_WEBAPP_URL: str | None = None

    # Public infra
    PUBLIC_BASE_URL: str = "http://localhost:8000"
    COOKIE_DOMAIN: str | None = None

    # Alerts
    ALERT_FAILED_LOGIN_THRESHOLD: int = 10
    ALERT_500_THRESHOLD: int = 50
    ALERT_RATE_LIMIT_THRESHOLD: int = 100
    ALERT_WINDOW_SECONDS: int = 60

    ALERT_DEFAULT_COOLDOWN_SECONDS: int = 300

    # WebSocket
    WS_HEARTBEAT_SECONDS: int = 30
    WS_MAX_CONNECTIONS: int = 1000
    # Realtime send bounds. Fanout uses direct concurrent sends in bounded
    # batches plus one send_lock per websocket; there is no long-lived writer
    # task/queue per socket. WS_SOCKET_QUEUE_SIZE is kept as a legacy ignored
    # setting so older .env files remain accepted during rolling updates.
    WS_SEND_TIMEOUT_SECONDS: float = 2.0
    WS_BROADCAST_BATCH_SIZE: int = 100
    WS_SOCKET_QUEUE_SIZE: int = 128

    # Metrics transport / Valkey Stream
    METRICS_TRANSPORT: str = "local"

    VALKEY_STREAM_METRICS_KEY: str = "metrics:stream"
    VALKEY_STREAM_METRICS_GROUP: str = "metrics-workers"
    VALKEY_STREAM_METRICS_CONSUMER: str = "metrics-consumer-1"
    VALKEY_STREAM_METRICS_BATCH_SIZE: int = 200
    VALKEY_STREAM_METRICS_BLOCK_MS: int = 5000
    VALKEY_STREAM_METRICS_MAX_LEN: int = 100000

    # Non-blocking in-process producers for audit/metrics Valkey Streams.
    # API/event-loop code only enqueues; dedicated threads batch XADD calls.
    VALKEY_STREAM_PRODUCER_QUEUE_SIZE: int = 50000
    VALKEY_STREAM_PRODUCER_FLUSH_MS: int = 10

    # Notifications transport / Valkey Stream
    NOTIFICATIONS_TRANSPORT: str = "valkey_stream"

    VALKEY_STREAM_NOTIFICATIONS_KEY: str = "notifications:stream"
    VALKEY_STREAM_NOTIFICATIONS_GROUP: str = "notification-workers"
    VALKEY_STREAM_NOTIFICATIONS_CONSUMER: str = "notification-consumer-1"
    VALKEY_STREAM_NOTIFICATIONS_BATCH_SIZE: int = 100
    VALKEY_STREAM_NOTIFICATIONS_BLOCK_MS: int = 5000
    VALKEY_STREAM_NOTIFICATIONS_MAX_LEN: int = 100000

    # Valkey Stream DLQ
    VALKEY_STREAM_DLQ_MAX_LEN: int = 100000

    # Stream retry
    VALKEY_STREAM_MAX_RETRIES: int = 3

    # User notifications
    NOTIFICATIONS_TTL_SECONDS: int = 172800
    NOTIFICATIONS_MAX_PER_USER: int = 100

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


    @model_validator(mode="after")
    def load_file_secrets(self):
        # Docker Compose and Kubernetes secrets are usually mounted as files.
        # Every *_FILE value wins over the plain env value when present.
        for value_field, file_field in (
            ("POSTGRES_PASSWORD", "POSTGRES_PASSWORD_FILE"),
            ("SECRET_KEY", "SECRET_KEY_FILE"),
            ("CLICKHOUSE_PASSWORD", "CLICKHOUSE_PASSWORD_FILE"),
        ):
            file_path = getattr(self, file_field, None)
            if not file_path:
                continue
            try:
                value = open(file_path, "r", encoding="utf-8").read().strip()
            except OSError:
                continue
            if value:
                setattr(self, value_field, value)
        return self

    @property
    def database_url(self) -> str:
        return (
            f"postgresql://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    @property
    def cors_origins_list(self) -> list[str]:
        return [
            item.strip()
            for item in self.CORS_ORIGINS.split(",")
            if item.strip()
        ]

    @property
    def seed_default_whitelist_ips_list(self) -> list[str]:
        return [
            item.strip()
            for item in self.SEED_DEFAULT_WHITELIST_IPS.split(",")
            if item.strip()
        ]


settings = Settings()
