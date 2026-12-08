from __future__ import annotations

import atexit
import json
import logging
import queue
import threading
import time
from dataclasses import dataclass, field
from typing import Any
from uuid import uuid4

from app.core.valkey import valkey_client

logger = logging.getLogger(__name__)


# One checkpoint per logical batch, not one key per telemetry event. Valkey
# executes this script without interleaving. Reserve progress before XADD and
# revert it if XADD fails (Lua errors do not roll back prior writes). Retrying
# the same batch after a lost response resumes at the stored cursor.
_BATCH_CHECKPOINT_TTL_SECONDS = 3600
_APPEND_BATCH_LUA = r"""
local previous = tonumber(redis.call('GET', KEYS[2]) or '0')
local total = #ARGV - 2
if previous < 0 or previous > total then
    return redis.error_reply('invalid telemetry batch checkpoint')
end
for i = previous + 1, total do
    redis.call('SET', KEYS[2], i, 'EX', ARGV[2])
    local result = redis.pcall('XADD', KEYS[1], 'MAXLEN', '~', ARGV[1], '*', 'payload', ARGV[i + 2])
    if type(result) == 'table' and result.err then
        if i == 1 then
            redis.call('DEL', KEYS[2])
        else
            redis.call('SET', KEYS[2], i - 1, 'EX', ARGV[2])
        end
        return result
    end
end
-- Extend the retry horizon on successful replay, without duplicating rows.
redis.call('EXPIRE', KEYS[2], ARGV[2])
return total
"""


@dataclass
class _Counters:
    enqueued: int = 0
    sent: int = 0
    dropped: int = 0
    batches: int = 0
    failures: int = 0
    retries: int = 0
    max_queue_depth: int = 0
    lock: threading.Lock = field(default_factory=threading.Lock, repr=False)


_registry_lock = threading.Lock()
_registry: dict[str, "BufferedValkeyStreamWriter"] = {}


class BufferedValkeyStreamWriter:
    """Non-blocking producer for Valkey Streams.

    API request handlers only enqueue Python dictionaries into a bounded local
    queue. A dedicated daemon thread appends each batch with a retry checkpoint.
    This keeps synchronous network I/O away from the ASGI event loop while still
    preserving the existing Valkey Stream worker architecture.
    """

    def __init__(
        self,
        *,
        name: str,
        stream: str,
        max_len: int,
        queue_size: int = 50000,
        batch_size: int = 200,
        flush_ms: int = 10,
    ) -> None:
        self.name = str(name)
        self.stream = str(stream)
        self.max_len = max(1, int(max_len))
        self.queue_size = max(100, int(queue_size))
        self.batch_size = max(1, int(batch_size))
        self.flush_seconds = max(0.001, float(flush_ms) / 1000.0)
        self._queue: queue.Queue[dict[str, Any]] = queue.Queue(maxsize=self.queue_size)
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._start_lock = threading.Lock()
        self._counters = _Counters()

        with _registry_lock:
            _registry[self.name] = self
        atexit.register(self.close)

    def _ensure_started(self) -> None:
        thread = self._thread
        if thread is not None and thread.is_alive():
            return
        with self._start_lock:
            thread = self._thread
            if thread is not None and thread.is_alive():
                return
            self._stop.clear()
            self._thread = threading.Thread(
                target=self._run,
                name=f"slime-stream-{self.name}",
                daemon=True,
            )
            self._thread.start()

    def enqueue(self, payload: dict[str, Any]) -> bool:
        self._ensure_started()
        item = dict(payload)
        try:
            self._queue.put_nowait(item)
        except queue.Full:
            with self._counters.lock:
                self._counters.dropped += 1
            logger.error(
                "valkey_stream_buffer_full name=%s queue_size=%s stream=%s",
                self.name,
                self.queue_size,
                self.stream,
            )
            return False

        depth = self._queue.qsize()
        with self._counters.lock:
            self._counters.enqueued += 1
            if depth > self._counters.max_queue_depth:
                self._counters.max_queue_depth = depth
        return True

    def _take_batch(self) -> list[dict[str, Any]]:
        try:
            first = self._queue.get(timeout=0.25)
        except queue.Empty:
            return []

        batch = [first]
        deadline = time.monotonic() + self.flush_seconds
        while len(batch) < self.batch_size:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            try:
                batch.append(self._queue.get(timeout=remaining))
            except queue.Empty:
                break
        return batch

    def _send_batch(self, batch: list[dict[str, Any]]) -> None:
        if not batch:
            return
        # Freeze both identity and payload across all network retries. Separate
        # batches with identical payloads are distinct legitimate events.
        marker = f"{self.stream}:producer-batch:{uuid4().hex}"
        serialized = None
        attempt = 0
        while True:
            try:
                if serialized is None:
                    serialized = [json.dumps(payload, ensure_ascii=False, default=str) for payload in batch]
                pipeline = valkey_client.pipeline(transaction=False)
                pipeline.eval(_APPEND_BATCH_LUA, 2, self.stream, marker,
                              self.max_len, _BATCH_CHECKPOINT_TTL_SECONDS, *serialized)
                replies = pipeline.execute()
                if replies != [len(batch)]:
                    raise RuntimeError("Unexpected telemetry append result")
                with self._counters.lock:
                    self._counters.sent += len(batch)
                    self._counters.batches += 1
                return
            except Exception as exc:
                attempt += 1
                with self._counters.lock:
                    self._counters.failures += 1
                    self._counters.retries += 1
                if self._stop.is_set():
                    logger.warning(
                        "valkey_stream_buffer_shutdown_drop name=%s size=%s error=%s",
                        self.name,
                        len(batch),
                        exc,
                    )
                    return
                delay = min(2.0, 0.05 * (2 ** min(attempt - 1, 5)))
                logger.warning(
                    "valkey_stream_buffer_retry name=%s size=%s retry_in=%.2fs error=%s",
                    self.name,
                    len(batch),
                    delay,
                    exc,
                )
                time.sleep(delay)

    def _run(self) -> None:
        while not self._stop.is_set() or not self._queue.empty():
            batch = self._take_batch()
            if not batch:
                continue
            try:
                self._send_batch(batch)
            finally:
                for _ in batch:
                    try:
                        self._queue.task_done()
                    except ValueError:
                        break

    def snapshot(self) -> dict[str, Any]:
        with self._counters.lock:
            counters = {
                "enqueued": self._counters.enqueued,
                "sent": self._counters.sent,
                "dropped": self._counters.dropped,
                "batches": self._counters.batches,
                "failures": self._counters.failures,
                "retries": self._counters.retries,
                "max_queue_depth": self._counters.max_queue_depth,
            }
        thread = self._thread
        return {
            "name": self.name,
            "stream": self.stream,
            "queue_depth": self._queue.qsize(),
            "queue_size": self.queue_size,
            "batch_size": self.batch_size,
            "thread_alive": bool(thread and thread.is_alive()),
            **counters,
        }

    def close(self, timeout: float = 2.0) -> None:
        self._stop.set()
        thread = self._thread
        if thread is not None and thread.is_alive() and thread is not threading.current_thread():
            thread.join(timeout=max(0.0, float(timeout)))


def buffered_stream_stats() -> dict[str, dict[str, Any]]:
    with _registry_lock:
        writers = list(_registry.items())
    return {name: writer.snapshot() for name, writer in writers}
