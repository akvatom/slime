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
    VALKEY_USERNAME: str | None = None
    VALKEY_PASSWORD: str | None = None
    VALKEY_PREFIX: str = "slime"

    # Modules
    # Comma-separated module list. Empty or "*" means all discovered modules.
    # Core is always enabled because it contains auth/health/platform routes.
    SLIME_ENABLED_MODULES: str | None = None

    # JWT / Auth
    SECRET_KEY: str = "change-this-secret-key"
    SECRET_KEY_FILE: str | None = None
    # Data-at-rest encryption is intentionally separated from JWT signing.
    # Existing deployments may leave this empty; secret_box will fall back to
    # SECRET_KEY and can read legacy ciphertext during a gradual key rollout.
    DATA_ENCRYPTION_KEY: str | None = None
    DATA_ENCRYPTION_KEY_FILE: str | None = None
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_MINUTES: int = 43200
    REFRESH_COOKIE_NAME: str = "slime_refresh_token"
    REFRESH_COOKIE_SECURE: bool = False
    REFRESH_COOKIE_SAMESITE: str = "lax"
    REFRESH_COOKIE_PATH: str = "/api/v1/auth"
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
    AUTH_LOGIN_ACCOUNT_RATE_LIMIT: int = 10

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
    SEED_ADMIN_PASSWORD: str = ""
    SEED_ADMIN_FULL_NAME: str = "Administrator"
    SEED_DEFAULT_WHITELIST_IPS: str = ""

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
    TELEGRAM_WEBAPP_INIT_DATA_MAX_AGE_SECONDS: int = 900

    # Core storage endpoints are public by default. Set this only when the
    # deployment intentionally uses an RFC1918/internal S3-compatible service.
    STORAGE_ALLOW_PRIVATE_ENDPOINTS: bool = False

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

    # Helpdesk left-column updates are global, but they do not need one frame
    # per message. Dirty customer ids are coalesced and batch-serialized before
    # one websocket event is sent to all operators.
    HELPDESK_WS_COALESCE_MS: int = 250
    HELPDESK_WS_COALESCE_BATCH_SIZE: int = 250

    # Admission control for synchronous Helpdesk HTTP work. These guards run
    # before FastAPI enters its worker thread pool / SQLAlchemy pool.
    HELPDESK_HTTP_MAX_CONCURRENT: int = 10
    HELPDESK_HTTP_QUEUE_TIMEOUT_MS: int = 500
    HELPDESK_WRITE_MAX_CONCURRENT: int = 4
    HELPDESK_WRITE_QUEUE_TIMEOUT_MS: int = 500
    HELPDESK_ASSIGNMENT_POLL_SECONDS: float = 1.0
    HELPDESK_ASSIGNMENT_BATCH_SIZE: int = 100
    HELPDESK_MEDIA_DOWNLOAD_TIMEOUT_SECONDS: int = 60
    VALKEY_STREAM_HELPDESK_MEDIA_KEY: str = "helpdesk:media"
    VALKEY_STREAM_HELPDESK_MEDIA_GROUP: str = "helpdesk-media-workers"
    VALKEY_STREAM_HELPDESK_MEDIA_CONSUMER: str = "helpdesk-media-consumer-1"
    VALKEY_STREAM_HELPDESK_MEDIA_BATCH_SIZE: int = 20
    VALKEY_STREAM_HELPDESK_MEDIA_BLOCK_MS: int = 5000
    VALKEY_STREAM_HELPDESK_MEDIA_MAX_LEN: int = 100000

    # Audit transport / Valkey Stream
    AUDIT_TRANSPORT: str = "local"

    VALKEY_STREAM_AUDIT_KEY: str = "audit:stream"
    VALKEY_STREAM_AUDIT_GROUP: str = "audit-workers"
    VALKEY_STREAM_AUDIT_CONSUMER: str = "audit-consumer-1"
    VALKEY_STREAM_AUDIT_BATCH_SIZE: int = 100
    VALKEY_STREAM_AUDIT_BLOCK_MS: int = 5000
    VALKEY_STREAM_AUDIT_MAX_LEN: int = 100000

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

    # Constructor runtime inbound queue / worker
    VALKEY_STREAM_CONSTRUCTOR_RUNTIME_KEY: str = "constructor:runtime"
    VALKEY_STREAM_CONSTRUCTOR_RUNTIME_GROUP: str = "constructor-runtime-workers"
    VALKEY_STREAM_CONSTRUCTOR_RUNTIME_CONSUMER: str = "constructor-runtime-consumer-1"
    VALKEY_STREAM_CONSTRUCTOR_RUNTIME_BATCH_SIZE: int = 50
    VALKEY_STREAM_CONSTRUCTOR_RUNTIME_BLOCK_MS: int = 5000
    VALKEY_STREAM_CONSTRUCTOR_RUNTIME_MAX_LEN: int = 100000

    # User notifications
    NOTIFICATIONS_TTL_SECONDS: int = 172800
    NOTIFICATIONS_MAX_PER_USER: int = 100

    AUDIT_WS_VALKEY_CHANNEL: str = "audit:ws:updated"

    TELEGRAM_CONSTRUCTOR_BOT_TOKEN: str | None = None

    # Telegram transport queue / worker
    TELEGRAM_TRANSPORT_BOT_TOKEN: str | None = None
    TELEGRAM_TRANSPORT_RATE_LIMIT_PER_SECOND: int = 30
    TELEGRAM_TRANSPORT_DOCUMENT_MAX_MB: int = 10
    TELEGRAM_TRANSPORT_AUDIO_MAX_MB: int = 20
    TELEGRAM_TRANSPORT_VOICE_MAX_MB: int = 1
    TELEGRAM_TRANSPORT_VIDEO_NOTE_MAX_SECONDS: int = 60

    VALKEY_STREAM_TELEGRAM_TRANSPORT_KEY: str = "transport:telegram:send"
    VALKEY_STREAM_TELEGRAM_TRANSPORT_GROUP: str = "telegram-transport-workers"
    VALKEY_STREAM_TELEGRAM_TRANSPORT_CONSUMER: str = "telegram-transport-consumer-1"
    VALKEY_STREAM_TELEGRAM_TRANSPORT_BATCH_SIZE: int = 30
    VALKEY_STREAM_TELEGRAM_TRANSPORT_BLOCK_MS: int = 5000
    VALKEY_STREAM_TELEGRAM_TRANSPORT_MAX_LEN: int = 100000

    # Telegram inbound queue / worker. Webhooks only authenticate and enqueue;
    # the dedicated worker owns Helpdesk/Constructor persistence so inbound bursts
    # cannot consume the API process DB pool. Active Helpdesk messages are
    # micro-batched into one transaction per batch.
    VALKEY_STREAM_TELEGRAM_INBOUND_KEY: str = "transport:telegram:inbound"
    VALKEY_STREAM_TELEGRAM_INBOUND_GROUP: str = "telegram-inbound-workers"
    VALKEY_STREAM_TELEGRAM_INBOUND_CONSUMER: str = "telegram-inbound-consumer-1"
    VALKEY_STREAM_TELEGRAM_INBOUND_BATCH_SIZE: int = 100
    VALKEY_STREAM_TELEGRAM_INBOUND_BLOCK_MS: int = 1000
    VALKEY_STREAM_TELEGRAM_INBOUND_MAX_LEN: int = 250000
    TELEGRAM_INBOUND_BACKPRESSURE_MAX_DEPTH: int = 200000
    TELEGRAM_INBOUND_DEPTH_CACHE_MS: int = 100
    TELEGRAM_INBOUND_MICROBATCH_MAX_SIZE: int = 100
    TELEGRAM_INBOUND_MICROBATCH_WAIT_MS: int = 20
    TELEGRAM_WEBHOOK_AUTH_CACHE_SECONDS: float = 5.0
    TELEGRAM_WEBHOOK_AUTH_STALE_SECONDS: float = 60.0
    TELEGRAM_WEBHOOK_ENQUEUE_IO_WORKERS: int = 32
    TELEGRAM_WEBHOOK_MAX_BODY_BYTES: int = 1048576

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
            ("DATA_ENCRYPTION_KEY", "DATA_ENCRYPTION_KEY_FILE"),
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

        if str(self.ENVIRONMENT or "").lower() == "production":
            weak = []
            if self.POSTGRES_PASSWORD == "postgres":
                weak.append("POSTGRES_PASSWORD")
            if self.SECRET_KEY == "change-this-secret-key" or len(str(self.SECRET_KEY)) < 32:
                weak.append("SECRET_KEY")
            if self.CLICKHOUSE_PASSWORD == "slime_password":
                weak.append("CLICKHOUSE_PASSWORD")
            if not self.VALKEY_PASSWORD or len(str(self.VALKEY_PASSWORD)) < 24:
                weak.append("VALKEY_PASSWORD")
            if self.DATA_ENCRYPTION_KEY is not None and len(str(self.DATA_ENCRYPTION_KEY)) < 32:
                weak.append("DATA_ENCRYPTION_KEY")
            seed_password = str(self.SEED_ADMIN_PASSWORD or "")
            if not seed_password or seed_password == "admin123" or len(seed_password) < 12:
                weak.append("SEED_ADMIN_PASSWORD")
            if weak:
                raise ValueError(
                    "Unsafe production secrets: " + ", ".join(sorted(set(weak)))
                )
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
