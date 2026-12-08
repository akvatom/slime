from datetime import UTC, datetime
import hashlib
import hmac
import json
import secrets

import pyotp
from sqlalchemy.orm import Session

from app.core.audit import audit_event
from app.core.config import settings
from app.core.secret_box import decrypt_secret_value, encrypt_secret_value, is_encrypted_secret_value
from app.core.valkey import valkey_client
from app.core.valkey_keys import valkey_key
from app.models.core.user import User
from app.models.core.user_security_settings import UserSecuritySettings


_TWO_FACTOR_SETUP_TTL_SECONDS = 600
_TOTP_REPLAY_TTL_SECONDS = 120


class TwoFactorService:
    def __init__(self, db: Session):
        self.db = db

    def get_or_create_settings(self, user: User) -> UserSecuritySettings:
        user_settings = (
            self.db.query(UserSecuritySettings)
            .filter(UserSecuritySettings.user_id == user.id)
            .first()
        )

        if user_settings:
            if user_settings.otp_secret and not is_encrypted_secret_value(user_settings.otp_secret):
                user_settings.otp_secret = encrypt_secret_value(user_settings.otp_secret)
                self.db.commit()
                self.db.refresh(user_settings)
            return user_settings

        user_settings = UserSecuritySettings(user_id=user.id)
        self.db.add(user_settings)
        self.db.commit()
        self.db.refresh(user_settings)
        return user_settings

    def get_status(self, user: User) -> dict:
        user_settings = self.get_or_create_settings(user)
        return {"enabled": user_settings.otp_enabled}

    def _pending_setup_key(self, user_id: int) -> str:
        return valkey_key("2fa", "pending_setup", user_id)

    def _store_pending_secret(self, user: User, secret: str) -> None:
        payload = json.dumps(
            {
                "secret": encrypt_secret_value(secret),
                "created_at": datetime.now(UTC).isoformat(),
            }
        )
        valkey_client.setex(
            self._pending_setup_key(user.id),
            _TWO_FACTOR_SETUP_TTL_SECONDS,
            payload,
        )

    def _load_pending_secret(self, user: User) -> str | None:
        raw = valkey_client.get(self._pending_setup_key(user.id))
        if not raw:
            return None
        try:
            payload = json.loads(raw)
            value = str(payload.get("secret") or "")
            return decrypt_secret_value(value) if value else None
        except Exception:
            return None

    def setup(self, user: User) -> dict:
        # Keep the current 2FA secret active while a replacement is pending.
        self.get_or_create_settings(user)
        secret = pyotp.random_base32()
        self._store_pending_secret(user, secret)

        otpauth_url = pyotp.TOTP(secret).provisioning_uri(
            name=user.username,
            issuer_name=settings.TWO_FACTOR_ISSUER,
        )

        audit_event(
            action="OTP_SETUP_STARTED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
        )
        return {"secret": secret, "otpauth_url": otpauth_url}

    def _match_totp_counter(self, secret: str, code: str) -> int | None:
        clean_code = str(code or "").strip()
        if not clean_code:
            return None

        totp = pyotp.TOTP(secret)
        current_counter = int(datetime.now(UTC).timestamp() // totp.interval)
        for offset in (-1, 0, 1):
            counter = current_counter + offset
            if counter < 0:
                continue
            if hmac.compare_digest(totp.generate_otp(counter), clean_code):
                return counter
        return None

    def _consume_totp_once(self, user: User, secret: str, code: str) -> bool:
        counter = self._match_totp_counter(secret, code)
        if counter is None:
            return False

        secret_id = hashlib.sha256(secret.encode("utf-8")).hexdigest()[:16]
        key = valkey_key("2fa", "used_totp", user.id, secret_id, counter)
        return bool(
            valkey_client.set(
                key,
                "1",
                nx=True,
                ex=_TOTP_REPLAY_TTL_SECONDS,
            )
        )

    def confirm(self, user: User, code: str) -> dict:
        user_settings = self.get_or_create_settings(user)

        if self.is_locked(user):
            return {"ok": False, "error": "2FA temporarily locked"}

        pending_secret = self._load_pending_secret(user)
        if not pending_secret:
            return {"ok": False, "error": "OTP setup not started or expired"}

        if not self._consume_totp_once(user, pending_secret, code):
            self.register_failed_attempt(user)
            audit_event(
                action="OTP_CONFIRM_FAILED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
            )
            return {"ok": False, "error": "Invalid or already used OTP code"}

        replaced = bool(user_settings.otp_enabled and user_settings.otp_secret)
        user_settings.otp_secret = encrypt_secret_value(pending_secret)
        user_settings.otp_enabled = True
        user_settings.otp_confirmed_at = datetime.now(UTC)
        backup_codes = self.generate_backup_codes()
        self.store_backup_codes(user_settings, backup_codes)
        self.db.commit()

        valkey_client.delete(self._pending_setup_key(user.id))
        self.reset_attempts(user)

        audit_event(
            action="OTP_REPLACED" if replaced else "OTP_ENABLED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
        )
        return {
            "ok": True,
            "backup_codes": backup_codes,
            "replaced": replaced,
        }

    def disable(self, user: User, code: str) -> dict:
        user_settings = self.get_or_create_settings(user)

        if not user_settings.otp_enabled or not user_settings.otp_secret:
            return {"ok": True}

        if not self.verify_login_code(user, code):
            audit_event(
                action="OTP_DISABLE_FAILED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
            )
            return {"ok": False, "error": "Invalid, reused, or locked OTP code"}

        user_settings.otp_enabled = False
        user_settings.otp_secret = None
        user_settings.otp_confirmed_at = None
        user_settings.backup_codes_hash = None
        self.db.commit()
        valkey_client.delete(self._pending_setup_key(user.id))

        audit_event(
            action="OTP_DISABLED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
        )
        return {"ok": True}

    def verify_login_code(self, user: User, code: str | None) -> bool:
        user_settings = self.get_or_create_settings(user)

        if not user_settings.otp_enabled:
            return True

        if self.is_locked(user):
            audit_event(
                action="OTP_LOGIN_LOCKED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
                metadata={"retry_after_seconds": self.get_lock_ttl(user)},
            )
            return False

        if not user_settings.otp_secret or not code:
            self.register_failed_attempt(user)
            audit_event(
                action="OTP_LOGIN_FAILED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
                metadata={"reason": "missing_code"},
            )
            return False

        clean_code = code.strip()
        otp_secret = decrypt_secret_value(user_settings.otp_secret)

        if self._consume_totp_once(user, otp_secret, clean_code):
            self.reset_attempts(user)
            return True

        if self.verify_backup_code(user_settings, clean_code):
            self.reset_attempts(user)
            audit_event(
                action="BACKUP_CODE_USED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
            )
            return True

        self.register_failed_attempt(user)
        audit_event(
            action="OTP_LOGIN_FAILED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
            metadata={"reason": "invalid_or_replayed_code"},
        )
        return False

    def generate_backup_codes(self) -> list[str]:
        return [
            f"{secrets.token_hex(4)}-{secrets.token_hex(4)}"
            for _ in range(10)
        ]

    def hash_backup_code(self, code: str) -> str:
        return hashlib.sha256(code.strip().lower().encode("utf-8")).hexdigest()

    def store_backup_codes(
        self,
        user_settings: UserSecuritySettings,
        codes: list[str],
    ) -> None:
        user_settings.backup_codes_hash = json.dumps(
            [self.hash_backup_code(code) for code in codes]
        )

    def verify_backup_code(
        self,
        user_settings: UserSecuritySettings,
        code: str,
    ) -> bool:
        if not user_settings.backup_codes_hash:
            return False

        try:
            hashes = json.loads(user_settings.backup_codes_hash)
        except Exception:
            return False

        code_hash = self.hash_backup_code(code)
        if code_hash not in hashes:
            return False

        hashes.remove(code_hash)
        user_settings.backup_codes_hash = json.dumps(hashes)
        self.db.commit()
        return True

    def get_attempts_key(self, user_id: int) -> str:
        return valkey_key("2fa", "attempts", user_id)

    def get_lock_key(self, user_id: int) -> str:
        return valkey_key("2fa", "lock", user_id)

    def is_locked(self, user: User) -> bool:
        return bool(valkey_client.get(self.get_lock_key(user.id)))

    def get_lock_ttl(self, user: User) -> int:
        return valkey_client.ttl(self.get_lock_key(user.id))

    def reset_attempts(self, user: User) -> None:
        valkey_client.delete(self.get_attempts_key(user.id))
        valkey_client.delete(self.get_lock_key(user.id))

    def register_failed_attempt(self, user: User) -> None:
        attempts_key = self.get_attempts_key(user.id)
        current = valkey_client.incr(attempts_key)

        if current == 1:
            valkey_client.expire(
                attempts_key,
                settings.TWO_FACTOR_ATTEMPTS_WINDOW_SECONDS,
            )

        if current >= settings.TWO_FACTOR_MAX_ATTEMPTS:
            valkey_client.setex(
                self.get_lock_key(user.id),
                settings.TWO_FACTOR_LOCK_SECONDS,
                "1",
            )
            audit_event(
                action="OTP_LOGIN_LOCKED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
                metadata={
                    "attempts": current,
                    "lock_seconds": settings.TWO_FACTOR_LOCK_SECONDS,
                },
            )
