import hashlib
import hmac
import json
import secrets
import time
import urllib.parse
import urllib.request

from sqlalchemy.orm import Session

from app.models.core.telegram_bot_settings import TelegramBotSettings
from app.core.config import settings
from app.core.secret_box import decrypt_secret_value, encrypt_secret_value, is_encrypted_secret_value


def mask_secret(value: str | None) -> str | None:
    if not value:
        return None

    if len(value) <= 12:
        return "***MASKED***"

    return f"{value[:6]}***{value[-4:]}"


class TelegramBotService:
    SYSTEM_WEBHOOK_PATH = "/api/v1/telegram/bot/webhook"

    def __init__(self, db: Session):
        self.db = db

    def get_settings_row(self) -> TelegramBotSettings:
        row = self.db.query(TelegramBotSettings).first()

        if not row:
            row = TelegramBotSettings(
                enabled=False,
                webhook_secret=encrypt_secret_value(self.generate_secret()),
            )
            self.db.add(row)
            self.db.commit()
            self.db.refresh(row)

        self.ensure_webhook_credentials(row)
        return row

    def get_settings(self) -> dict:
        row = self.get_settings_row()
        bot_token = self.get_bot_token(row)
        webhook_secret = self.get_webhook_secret(row)
        webhook_url = self.get_webhook_url(row)

        return {
            "enabled": row.enabled,
            "bot_username": row.bot_username,
            "bot_token_masked": mask_secret(bot_token),
            "webhook_url": webhook_url,
            "webhook_secret_masked": mask_secret(webhook_secret),
        }

    def generate_secret(self) -> str:
        return secrets.token_urlsafe(48)

    def generate_path_token(self) -> str:
        return secrets.token_urlsafe(32)

    def public_api_base(self) -> str:
        return (settings.PUBLIC_BASE_URL or "").rstrip("/")

    def build_webhook_url(self, path_token: str) -> str | None:
        public_base = self.public_api_base()
        if not public_base:
            return None

        return f"{public_base}{self.SYSTEM_WEBHOOK_PATH}/{path_token}"

    def extract_path_token(self, webhook_url: str | None) -> str | None:
        if not webhook_url:
            return None

        marker = f"{self.SYSTEM_WEBHOOK_PATH}/"
        if marker not in webhook_url:
            return None

        token = webhook_url.rsplit("/", 1)[-1].strip()
        return token or None

    def ensure_webhook_credentials(self, row: TelegramBotSettings) -> TelegramBotSettings:
        changed = False

        if not row.webhook_secret:
            row.webhook_secret = encrypt_secret_value(self.generate_secret())
            changed = True
        elif not is_encrypted_secret_value(row.webhook_secret):
            row.webhook_secret = encrypt_secret_value(row.webhook_secret)
            changed = True

        if row.bot_token and not is_encrypted_secret_value(row.bot_token):
            row.bot_token = encrypt_secret_value(row.bot_token)
            changed = True

        if not self.extract_path_token(row.webhook_url):
            webhook_url = self.build_webhook_url(self.generate_path_token())
            if webhook_url:
                row.webhook_url = webhook_url
                changed = True

        if changed:
            self.db.commit()
            self.db.refresh(row)

        return row

    def regenerate_webhook_credentials(self) -> dict:
        row = self.get_settings_row()
        webhook_url = self.build_webhook_url(self.generate_path_token())

        if not webhook_url:
            return {"ok": False, "error": "PUBLIC_BASE_URL is empty"}

        row.webhook_url = webhook_url
        row.webhook_secret = encrypt_secret_value(self.generate_secret())
        self.db.commit()
        self.db.refresh(row)

        return {"ok": True, **self.get_settings()}

    def validate_path_token(self, row: TelegramBotSettings, path_token: str) -> bool:
        expected = self.extract_path_token(self.get_webhook_url(row))
        return bool(expected and hmac.compare_digest(expected, path_token or ""))

    def get_bot_token(self, row: TelegramBotSettings) -> str | None:
        stored = decrypt_secret_value(row.bot_token)
        return stored or settings.TELEGRAM_BOT_TOKEN

    def get_webhook_secret(self, row: TelegramBotSettings) -> str | None:
        stored = decrypt_secret_value(row.webhook_secret)
        return stored or settings.TELEGRAM_WEBHOOK_SECRET

    def get_webhook_url(self, row: TelegramBotSettings) -> str | None:
        return row.webhook_url or settings.TELEGRAM_WEBHOOK_URL

    def get_webapp_url(self) -> str | None:
        return settings.TELEGRAM_WEBAPP_URL

    def verify_webapp_init_data(self, init_data: str) -> dict | None:
        row = self.get_settings_row()
        bot_token = self.get_bot_token(row)

        if not bot_token or not init_data:
            return None

        parsed = urllib.parse.parse_qs(init_data, keep_blank_values=True)
        received_hash = (parsed.get("hash") or [None])[0]

        if not received_hash:
            return None

        data_check_parts = []
        for key in sorted(parsed.keys()):
            if key == "hash":
                continue
            data_check_parts.append(f"{key}={parsed[key][0]}")

        data_check_string = "\n".join(data_check_parts)
        secret_key = hmac.new(
            b"WebAppData",
            bot_token.encode("utf-8"),
            hashlib.sha256,
        ).digest()
        expected_hash = hmac.new(
            secret_key,
            data_check_string.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

        if not hmac.compare_digest(expected_hash, received_hash):
            return None

        auth_date_raw = (parsed.get("auth_date") or [None])[0]
        try:
            auth_date = int(auth_date_raw or "0")
        except (TypeError, ValueError):
            return None

        if auth_date <= 0 or time.time() - auth_date > max(60, int(settings.TELEGRAM_WEBAPP_INIT_DATA_MAX_AGE_SECONDS or 900)):
            return None

        user_raw = (parsed.get("user") or [None])[0]
        user = json.loads(user_raw) if user_raw else {}

        return {
            "user": user,
            "auth_date": auth_date_raw,
            "query_id": (parsed.get("query_id") or [None])[0],
            # Stable signed fingerprint used by Employee WebApp device-binding
            # replay protection. Unlike the raw query string, this cannot be
            # changed by merely reordering query parameters.
            "hash": received_hash,
        }

    def update_settings(self, data) -> dict:
        row = self.get_settings_row()

        row.enabled = data.enabled

        if data.bot_token:
            row.bot_token = encrypt_secret_value(data.bot_token.strip())

        self.ensure_webhook_credentials(row)
        self.db.commit()
        self.db.refresh(row)

        return self.get_settings()

    def test_bot(self) -> dict:
        row = self.get_settings_row()
        bot_token = self.get_bot_token(row)

        if not bot_token:
            return {
                "ok": False,
                "error": "Bot token is empty",
            }

        url = f"https://api.telegram.org/bot{bot_token}/getMe"

        try:
            with urllib.request.urlopen(url, timeout=8) as response:
                data = json.loads(response.read().decode("utf-8"))

            if data.get("ok"):
                result = data.get("result") or {}
                row.bot_username = result.get("username")
                self.db.commit()

            return data
        except Exception as exc:
            return {
                "ok": False,
                "error": str(exc),
            }

    def set_webhook(self) -> dict:
        row = self.get_settings_row()
        bot_token = self.get_bot_token(row)
        webhook_url = self.get_webhook_url(row)
        webhook_secret = self.get_webhook_secret(row)

        if not bot_token:
            return {"ok": False, "error": "Bot token is empty"}

        if not webhook_url:
            return {"ok": False, "error": "Webhook URL is empty"}

        if not webhook_secret:
            webhook_secret = self.generate_secret()
            row.webhook_secret = encrypt_secret_value(webhook_secret)
            self.db.commit()
            self.db.refresh(row)

        url = f"https://api.telegram.org/bot{bot_token}/setWebhook"

        payload = json.dumps({
            "url": webhook_url,
            "secret_token": webhook_secret,
            "allowed_updates": [
                "message",
                "callback_query",
                "web_app_data",
            ],
        }).encode("utf-8")

        request = urllib.request.Request(
            url,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )

        try:
            with urllib.request.urlopen(request, timeout=8) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            return {
                "ok": False,
                "error": str(exc),
            }

    def delete_webhook(self) -> dict:
        row = self.get_settings_row()
        bot_token = self.get_bot_token(row)

        if not bot_token:
            return {"ok": False, "error": "Bot token is empty"}

        url = f"https://api.telegram.org/bot{bot_token}/deleteWebhook"

        try:
            with urllib.request.urlopen(url, timeout=8) as response:
                return json.loads(response.read().decode("utf-8"))
        except Exception as exc:
            return {
                "ok": False,
                "error": str(exc),
            }
