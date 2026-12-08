import json

from sqlalchemy.orm import Session

from app.models.core.alert_channel import AlertChannel
from app.models.core.alert_rule import AlertRule
from app.core.config import settings
from app.core.secret_box import decrypt_secret_value, encrypt_secret_value, is_encrypted_secret_value



def encode_channel_config(config: dict | None) -> str:
    raw = json.dumps(config or {}, ensure_ascii=False, separators=(",", ":"))
    return str(encrypt_secret_value(raw) or "")


def decode_channel_config(raw: str | None) -> dict:
    if not raw:
        return {}
    plaintext = decrypt_secret_value(raw)
    value = json.loads(plaintext or "{}")
    return value if isinstance(value, dict) else {}

DEFAULT_ALERT_RULES = [
    {
        "code": "ALERT_500_ERRORS",
        "title": "500 errors spike",
        "enabled": True,
        "threshold": settings.ALERT_500_THRESHOLD,
        "window_seconds": settings.ALERT_WINDOW_SECONDS,
        "cooldown_seconds": settings.ALERT_DEFAULT_COOLDOWN_SECONDS,
    },
    {
        "code": "ALERT_RATE_LIMIT_ABUSE",
        "title": "Rate limit abuse",
        "enabled": True,
        "threshold": settings.ALERT_RATE_LIMIT_THRESHOLD,
        "window_seconds": settings.ALERT_WINDOW_SECONDS,
        "cooldown_seconds": settings.ALERT_DEFAULT_COOLDOWN_SECONDS,
    },
    {
        "code": "ALERT_FAILED_LOGINS",
        "title": "Failed logins",
        "enabled": True,
        "threshold": settings.ALERT_FAILED_LOGIN_THRESHOLD,
        "window_seconds": 300,
        "cooldown_seconds": settings.ALERT_DEFAULT_COOLDOWN_SECONDS,
    },
]


def mask_config(channel_type: str, config: dict | None) -> dict | None:
    if not config:
        return None

    result = dict(config)

    if channel_type == "telegram" and result.get("bot_token"):
        token = result["bot_token"]
        result["bot_token"] = token[:8] + "***" + token[-4:] if len(token) > 12 else "***MASKED***"

    return result


class AlertService:
    def __init__(self, db: Session):
        self.db = db

    def seed_default_rules(self) -> None:
        for item in DEFAULT_ALERT_RULES:
            rule = self.db.query(AlertRule).filter(AlertRule.code == item["code"]).first()

            if not rule:
                self.db.add(AlertRule(**item))

        self.db.flush()

    def list_rules(self) -> list[AlertRule]:
        return self.db.query(AlertRule).order_by(AlertRule.id.asc()).all()

    def update_rule(self, rule_id: int, data) -> AlertRule | None:
        rule = self.db.query(AlertRule).filter(AlertRule.id == rule_id).first()
        if not rule:
            return None

        rule.enabled = data.enabled
        rule.threshold = data.threshold
        rule.window_seconds = data.window_seconds
        rule.cooldown_seconds = data.cooldown_seconds

        self.db.commit()
        self.db.refresh(rule)
        return rule

    def list_channels(self) -> list[dict]:
        channels = self.db.query(AlertChannel).order_by(AlertChannel.id.asc()).all()

        result = []
        for channel in channels:
            if channel.config_json and not is_encrypted_secret_value(channel.config_json):
                legacy = decode_channel_config(channel.config_json)
                channel.config_json = encode_channel_config(legacy)
                self.db.commit()
                self.db.refresh(channel)
            config = decode_channel_config(channel.config_json) if channel.config_json else None

            result.append({
                "id": channel.id,
                "name": channel.name,
                "type": channel.type,
                "enabled": channel.enabled,
                "config": mask_config(channel.type, config),
            })

        return result

    def create_channel(self, data) -> AlertChannel:
        channel = AlertChannel(
            name=data.name,
            type=data.type,
            enabled=data.enabled,
            config_json=encode_channel_config(data.config),
        )

        self.db.add(channel)
        self.db.commit()
        self.db.refresh(channel)
        return channel

    def update_channel(self, channel_id: int, data) -> AlertChannel | None:
        channel = self.db.query(AlertChannel).filter(AlertChannel.id == channel_id).first()
        if not channel:
            return None

        channel.name = data.name
        channel.enabled = data.enabled
        channel.config_json = encode_channel_config(data.config)

        self.db.commit()
        self.db.refresh(channel)
        return channel

    def delete_channel(self, channel_id: int) -> bool:
        channel = self.db.query(AlertChannel).filter(AlertChannel.id == channel_id).first()
        if not channel:
            return False

        self.db.delete(channel)
        self.db.commit()
        return True