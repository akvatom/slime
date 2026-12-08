import json
from datetime import UTC, datetime

from valkey.exceptions import ResponseError

from app.core.valkey import valkey_client
from app.core.valkey_keys import valkey_key




def stream_key(name: str) -> str:
    return valkey_key("stream", name)


def xadd_json(stream: str, payload: dict, max_len: int = 100000) -> str:
    return valkey_client.xadd(
        stream,
        {
            "payload": json.dumps(payload, ensure_ascii=False, default=str),
        },
        maxlen=max_len,
        approximate=True,
    )


def ensure_group(stream: str, group: str) -> None:
    try:
        valkey_client.xgroup_create(
            name=stream,
            groupname=group,
            id="0",
            mkstream=True,
        )
    except ResponseError as exc:
        if "BUSYGROUP" not in str(exc):
            raise


def read_group_json(
    stream: str,
    group: str,
    consumer: str,
    count: int,
    block_ms: int,
    start_id: str = ">",
) -> list[tuple[str, dict]]:
    rows = valkey_client.xreadgroup(
        groupname=group,
        consumername=consumer,
        streams={stream: start_id},
        count=count,
        block=block_ms,
    )

    result = []

    for _, messages in rows:
        for message_id, fields in messages:
            raw = fields.get("payload")
            if isinstance(raw, bytes):
                raw = raw.decode("utf-8")

            result.append((message_id, json.loads(raw)))

    return result


def ack(stream: str, group: str, message_id: str) -> None:
    valkey_client.xack(stream, group, message_id)


def dlq_key(stream: str) -> str:
    return f"{stream}:dlq"


# A source entry may be replayed after a lost server reply. PEL membership is
# the idempotency marker; do not enqueue again once the group has ACKed it.
# XPENDING, XADD and XACK execute without interleaving on the same Valkey.
_TRANSFER_PENDING_LUA = r"""
local pending = redis.call('XPENDING', KEYS[1], ARGV[1], ARGV[2], ARGV[2], 1)
if #pending == 0 then
    return 0
end
redis.call('XADD', KEYS[2], 'MAXLEN', '~', ARGV[3], '*', 'payload', ARGV[4])
redis.call('XACK', KEYS[1], ARGV[1], ARGV[2])
return 1
"""


def _transfer_pending(stream: str, group: str, message_id: str, destination: str,
                      payload: dict, max_len: int) -> None:
    valkey_client.eval(
        _TRANSFER_PENDING_LUA, 2, stream, destination, group, message_id,
        int(max_len), json.dumps(payload, ensure_ascii=False, default=str),
    )


def move_to_dlq(
    stream: str,
    group: str,
    message_id: str,
    payload: dict,
    error: Exception,
    max_len: int = 100000,
) -> None:
    dlq_payload = {
        **payload,
        "_dlq": {
            "source_stream": stream,
            "source_message_id": message_id,
            "error": str(error),
            "failed_at": datetime.now(UTC).isoformat(),
        },
    }

    _transfer_pending(stream, group, message_id, dlq_key(stream), dlq_payload, max_len)

def retry_or_dlq(
    stream: str,
    group: str,
    message_id: str,
    payload: dict,
    error: Exception,
    max_retries: int,
    max_len: int = 100000,
) -> None:
    meta = payload.get("_meta") or {}
    retries = int(meta.get("retries", 0))

    if retries < max_retries:
        next_payload = {
            **payload,
            "_meta": {
                **meta,
                "retries": retries + 1,
                "last_error": str(error),
                "last_failed_at": datetime.now(UTC).isoformat(),
            },
        }

        _transfer_pending(stream, group, message_id, stream, next_payload, max_len)
        return

    move_to_dlq(
        stream=stream,
        group=group,
        message_id=message_id,
        payload=payload,
        error=error,
        max_len=max_len,
    )