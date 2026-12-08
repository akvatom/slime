"""Conservative recovery of abandoned consumer-group entries.

A live consumer renews a lease independently of its (possibly blocking) job.
Recovery checks the old owner, idle age and both leases in one Lua command.
This is not fencing of external side effects across a network partition.
"""
from __future__ import annotations

import json
import logging
import threading
import time
import uuid
from contextlib import contextmanager

from app.core.valkey import valkey_client
from app.core.valkey_resilience import TRANSIENT_VALKEY_ERRORS

logger = logging.getLogger(__name__)
LEASE_SECONDS = 30
HEARTBEAT_SECONDS = 5
MIN_IDLE_MS = 120_000
SCAN_SECONDS = 2

_RENEW = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('EXPIRE', KEYS[1], ARGV[2])
end
return 0
"""
_RELEASE = """
if redis.call('GET', KEYS[1]) == ARGV[1] then
    return redis.call('DEL', KEYS[1])
end
return 0
"""
_CLAIM = """
if redis.call('GET', KEYS[3]) ~= ARGV[5] then return {} end
if redis.call('EXISTS', KEYS[2]) ~= 0 then return {} end
local p = redis.call('XPENDING', KEYS[1], ARGV[1], ARGV[3], ARGV[3], 1)
if #p == 0 or p[1][2] ~= ARGV[2] or p[1][3] < tonumber(ARGV[4]) then return {} end
local rows = redis.call('XCLAIM', KEYS[1], ARGV[1], ARGV[6], ARGV[4], ARGV[3])
-- XCLAIM removes a dangling PEL entry on modern Valkey when the stream entry
-- was trimmed. Do not fabricate a payload for such entries.
return rows
"""


def _lease_key(stream, group, consumer):
    return f'{stream}:consumer-lease:{group}:{consumer}'


class ConsumerLease:
    def __init__(self, stream, group, consumer):
        self.stream, self.group, self.consumer = stream, group, consumer
        self.key = _lease_key(stream, group, consumer)
        self.token = uuid.uuid4().hex
        self.stop = threading.Event()
        self.lost = threading.Event()
        self.cursor = '-'
        self.next_scan = 0.0

    def acquire(self):
        while True:
            try:
                if valkey_client.set(self.key, self.token, ex=LEASE_SECONDS, nx=True):
                    return
                # A lost SET reply may have established our own lease.
                if valkey_client.eval(_RENEW, 1, self.key, self.token, LEASE_SECONDS):
                    return
            except TRANSIENT_VALKEY_ERRORS:
                pass
            time.sleep(min(1, HEARTBEAT_SECONDS))

    def heartbeat(self):
        while not self.stop.wait(HEARTBEAT_SECONDS):
            try:
                if not valkey_client.eval(_RENEW, 1, self.key, self.token, LEASE_SECONDS):
                    self.lost.set()
                    logger.error('stream_consumer_lease_lost stream=%s consumer=%s', self.stream, self.consumer)
                    return
            except TRANSIENT_VALKEY_ERRORS:
                # Do not recreate a lease whose ownership may have changed.
                logger.warning('stream_consumer_heartbeat_unavailable stream=%s', self.stream)

    def check(self):
        if self.lost.is_set() or valkey_client.get(self.key) != self.token:
            self.lost.set()
            # SystemExit bypasses worker retry handlers. Restart under the
            # existing process supervisor rather than read as a stale owner.
            raise SystemExit('Stream consumer lease lost; restart required')

    def claim(self, count):
        self.check()
        now = time.monotonic()
        if now < self.next_scan:
            return []
        self.next_scan = now + SCAN_SECONDS
        # Page through the PEL, including live owners; otherwise one old live
        # owner at its head could starve all later dead owners forever.
        scan_count = max(32, min(512, int(count) * 4))
        rows = valkey_client.xpending_range(self.stream, self.group, min=self.cursor,
                                           max='+', count=scan_count, idle=MIN_IDLE_MS)
        result = []
        for row in rows:
            mid, owner = row['message_id'], row['consumer']
            self.cursor = '(' + mid
            if owner == self.consumer:
                continue
            claimed = valkey_client.eval(_CLAIM, 3, self.stream,
                                         _lease_key(self.stream, self.group, owner), self.key,
                                         self.group, owner, mid, MIN_IDLE_MS, self.token, self.consumer)
            for message_id, fields in claimed:
                # Lua returns a flat field/value array, unlike xreadgroup.
                values = dict(zip(fields[::2], fields[1::2]))
                result.append((message_id, json.loads(values['payload'])))
            if len(result) >= count:
                break
        else:
            if len(rows) < scan_count:
                self.cursor = '-'
        return result


@contextmanager
def worker_consumer_lease(worker):
    lease = ConsumerLease(worker.stream, worker.group, worker.consumer)
    lease.acquire()
    worker._consumer_lease = lease
    thread = threading.Thread(target=lease.heartbeat, daemon=True)
    thread.start()
    try:
        yield
    finally:
        lease.stop.set()
        try:
            valkey_client.eval(_RELEASE, 1, lease.key, lease.token)
        except TRANSIENT_VALKEY_ERRORS:
            pass
        worker._consumer_lease = None


def recover_foreign_pending(worker, count):
    lease = getattr(worker, '_consumer_lease', None)
    return lease.claim(count) if lease is not None else []


def check_consumer_lease(worker):
    lease = getattr(worker, '_consumer_lease', None)
    if lease is not None:
        lease.check()
