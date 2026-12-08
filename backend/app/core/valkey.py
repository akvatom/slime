from valkey import Valkey

from app.core.config import settings


# Valkey is used by Slime for queues, short-lived runtime state and pub/sub.
# On Windows/WSL/Docker Desktop the Valkey container can be restarted while
# backend/worker processes still keep old blocking connections. Keep the client
# configured for reconnect-friendly behaviour; long blocking operations still
# catch valkey.exceptions.ConnectionError in their own loops.
valkey_client = Valkey.from_url(
    settings.VALKEY_URL,
    username=(settings.VALKEY_USERNAME or "slime") if settings.VALKEY_PASSWORD else None,
    password=settings.VALKEY_PASSWORD or None,
    decode_responses=True,
    health_check_interval=30,
    socket_connect_timeout=5,
    socket_timeout=None,
    socket_keepalive=True,
    retry_on_timeout=True,
)
