import json
from dataclasses import dataclass

from sqlalchemy.orm import Session

from app.core.valkey_keys import valkey_key
from app.core.audit import audit_event
from app.core.clickhouse import get_clickhouse_client
from app.core.db import SessionLocal
from app.core.valkey import valkey_client
from app.models.core.alert_channel import AlertChannel
from app.models.core.alert_rule import AlertRule
from app.services.core.alert_service import decode_channel_config, encode_channel_config
from app.core.secret_box import is_encrypted_secret_value
from app.modules.core.notification_producer import emit_notification


@dataclass
class AlertPayload:
    code: str
    title: str
    count: int
    window_seconds: int
    entity_name: str | None = None
    metadata: dict | None = None


def should_emit_alert(key: str, cooldown_seconds: int) -> bool:
    suppression_key = valkey_key("alert", "suppression", key)

    if valkey_client.exists(suppression_key):
        return False

    valkey_client.setex(suppression_key, cooldown_seconds, "1")
    return True


def format_alert(payload: AlertPayload) -> str:
    lines = [
        "🚨 <b>Slime Alert</b>",
        f"<b>Code:</b> {payload.code}",
        f"<b>Title:</b> {payload.title}",
        f"<b>Count:</b> {payload.count}",
        f"<b>Window:</b> {payload.window_seconds}s",
    ]

    if payload.entity_name:
        lines.append(f"<b>Entity:</b> {payload.entity_name}")

    if payload.metadata:
        lines.append("")
        lines.append("<b>Metadata:</b>")
        for key, value in payload.metadata.items():
            lines.append(f"- {key}: {value}")

    return "\n".join(lines)


def get_enabled_channels(db: Session) -> list[AlertChannel]:
    return (
        db.query(AlertChannel)
        .filter(AlertChannel.enabled.is_(True))
        .all()
    )


def notify_channels(db: Session, payload: AlertPayload) -> None:
    text = format_alert(payload)
    channels = get_enabled_channels(db)

    for channel in channels:
        try:
            if channel.config_json and not is_encrypted_secret_value(channel.config_json):
                legacy = decode_channel_config(channel.config_json)
                channel.config_json = encode_channel_config(legacy)
                db.commit()
                db.refresh(channel)
            config = decode_channel_config(channel.config_json) if channel.config_json else {}

            emit_notification(
                channel=channel.type,
                notification_type="alert",
                target=config,
                payload={
                    "text": text,
                    "alert_code": payload.code,
                    "title": payload.title,
                    "count": payload.count,
                    "window_seconds": payload.window_seconds,
                },
                metadata={
                    "channel_id": channel.id,
                    "channel_name": channel.name,
                },
            )
        except Exception as exc:
            audit_event(
                action="ALERT_NOTIFICATION_ENQUEUE_FAILED",
                entity_type="alert_channel",
                entity_id=channel.id,
                entity_name=channel.name,
                metadata={
                    "alert_code": payload.code,
                    "channel_type": channel.type,
                    "error": str(exc),
                },
            )


def emit_alert(db: Session, rule: AlertRule, payload: AlertPayload, suppression_key: str) -> None:
    if not should_emit_alert(suppression_key, rule.cooldown_seconds):
        return

    audit_event(
        action=rule.code,
        entity_type="alert",
        entity_name=payload.entity_name,
        metadata={
            "title": rule.title,
            "count": payload.count,
            "threshold": rule.threshold,
            "window_seconds": rule.window_seconds,
            **(payload.metadata or {}),
        },
    )

    notify_channels(db, payload)


def get_rule(db: Session, code: str) -> AlertRule | None:
    return (
        db.query(AlertRule)
        .filter(AlertRule.code == code)
        .first()
    )


def check_500_errors(db: Session) -> None:
    rule = get_rule(db, "ALERT_500_ERRORS")
    if not rule or not rule.enabled:
        return

    client = get_clickhouse_client()

    query = """
        SELECT count()
        FROM audit_request_logs
        WHERE status_code >= 500
          AND created_at >= now() - INTERVAL {window:UInt32} SECOND
    """

    result = client.query(
        query,
        parameters={"window": rule.window_seconds},
    )

    count = int(result.result_rows[0][0])

    if count >= rule.threshold:
        emit_alert(
            db=db,
            rule=rule,
            suppression_key="500_errors",
            payload=AlertPayload(
                code=rule.code,
                title=rule.title,
                count=count,
                window_seconds=rule.window_seconds,
                metadata={
                    "threshold": rule.threshold,
                },
            ),
        )


def check_rate_limit_hits(db: Session) -> None:
    rule = get_rule(db, "ALERT_RATE_LIMIT_ABUSE")
    if not rule or not rule.enabled:
        return

    client = get_clickhouse_client()

    query = """
        SELECT count()
        FROM audit_event_logs
        WHERE action = 'RATE_LIMIT_TRIGGERED'
          AND created_at >= now() - INTERVAL {window:UInt32} SECOND
    """

    result = client.query(
        query,
        parameters={"window": rule.window_seconds},
    )

    count = int(result.result_rows[0][0])

    if count >= rule.threshold:
        emit_alert(
            db=db,
            rule=rule,
            suppression_key="rate_limit_abuse",
            payload=AlertPayload(
                code=rule.code,
                title=rule.title,
                count=count,
                window_seconds=rule.window_seconds,
                metadata={
                    "threshold": rule.threshold,
                },
            ),
        )


def check_failed_logins(db: Session) -> None:
    rule = get_rule(db, "ALERT_FAILED_LOGINS")
    if not rule or not rule.enabled:
        return

    client = get_clickhouse_client()

    query = """
        SELECT
            ip_address,
            count() AS total
        FROM audit_event_logs
        WHERE action = 'AUTH_LOGIN_FAILED'
          AND created_at >= now() - INTERVAL {window:UInt32} SECOND
        GROUP BY ip_address
        HAVING total >= {threshold:UInt32}
    """

    result = client.query(
        query,
        parameters={
            "window": rule.window_seconds,
            "threshold": rule.threshold,
        },
    )

    for row in result.result_rows:
        ip_address, total = row
        ip_value = ip_address or "unknown"

        emit_alert(
            db=db,
            rule=rule,
            suppression_key=f"failed_logins:{ip_value}",
            payload=AlertPayload(
                code=rule.code,
                title=rule.title,
                count=int(total),
                window_seconds=rule.window_seconds,
                entity_name=ip_value,
                metadata={
                    "ip_address": ip_value,
                    "threshold": rule.threshold,
                },
            ),
        )


def run_alert_checks() -> None:
    db = SessionLocal()

    try:
        check_500_errors(db)
        check_rate_limit_hits(db)
        check_failed_logins(db)
    finally:
        db.close()