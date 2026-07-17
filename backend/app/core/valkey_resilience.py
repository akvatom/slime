from __future__ import annotations

import random

from valkey.exceptions import BusyLoadingError
from valkey.exceptions import ConnectionError as ValkeyConnectionError
from valkey.exceptions import TimeoutError as ValkeyTimeoutError


TRANSIENT_VALKEY_ERRORS = (
    ValkeyConnectionError,
    ValkeyTimeoutError,
    BusyLoadingError,
    OSError,
)


def valkey_retry_delay(attempt: int, *, base: float = 0.5, cap: float = 5.0) -> float:
    """Small bounded backoff used by Valkey blocking readers.

    attempt is expected to start at 0. Jitter avoids several workers reconnecting
    in the same millisecond after a Docker/WSL Valkey restart.
    """

    bounded_attempt = max(0, min(attempt, 5))
    delay = min(cap, base * (2 ** bounded_attempt))
    return delay + random.uniform(0, 0.25)
