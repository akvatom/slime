from datetime import UTC, datetime
import hashlib
import json
import secrets
import pyotp
from sqlalchemy.orm import Session
from app.core.valkey import valkey_client
from app.core.config import settings
from app.core.audit import audit_event
from app.models.core.user import User
from app.models.core.user_security_settings import UserSecuritySettings
from app.core.valkey_keys import valkey_key

class TwoFactorService:
    def __init__(self, db: Session):
        self.db = db

    def get_or_create_settings(self, user: User) -> UserSecuritySettings:
        settings = (
            self.db.query(UserSecuritySettings)
            .filter(UserSecuritySettings.user_id == user.id)
            .first()
        )

        if settings:
            return settings

        settings = UserSecuritySettings(user_id=user.id)
        self.db.add(settings)
        self.db.commit()
        self.db.refresh(settings)

        return settings

    def get_status(self, user: User) -> dict:
        settings = self.get_or_create_settings(user)

        return {
            "enabled": settings.otp_enabled,
        }

    def setup(self, user: User) -> dict:
        user_settings = self.get_or_create_settings(user)

        secret = pyotp.random_base32()
        user_settings.otp_secret = secret
        user_settings.otp_enabled = False
        user_settings.otp_confirmed_at = None

        self.db.commit()

        issuer = settings.TWO_FACTOR_ISSUER
        otpauth_url = pyotp.TOTP(secret).provisioning_uri(
            name=user.username,
            issuer_name=issuer,
        )

        audit_event(
            action="OTP_SETUP_STARTED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
        )

        return {
            "secret": secret,
            "otpauth_url": otpauth_url,
        }

    def confirm(self, user: User, code: str) -> dict:
        settings = self.get_or_create_settings(user)

        if not settings.otp_secret:
            return {
                "ok": False,
                "error": "OTP setup not started",
            }

        valid = pyotp.TOTP(settings.otp_secret).verify(
            code.strip(),
            valid_window=1,
        )

        if not valid:
            audit_event(
                action="OTP_CONFIRM_FAILED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
            )

            return {
                "ok": False,
                "error": "Invalid OTP code",
            }

        settings.otp_enabled = True
        settings.otp_confirmed_at = datetime.now(UTC)
        backup_codes = self.generate_backup_codes()
        self.store_backup_codes(settings, backup_codes)
        self.db.commit()

        audit_event(
            action="OTP_ENABLED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
        )

        return {
            "ok": True,
            "backup_codes": backup_codes,
        }

    def disable(self, user: User, code: str) -> dict:
        settings = self.get_or_create_settings(user)

        if not settings.otp_enabled or not settings.otp_secret:
            return {
                "ok": True,
            }

        valid = pyotp.TOTP(settings.otp_secret).verify(
            code.strip(),
            valid_window=1,
        )

        if not valid:
            audit_event(
                action="OTP_DISABLE_FAILED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
            )

            return {
                "ok": False,
                "error": "Invalid OTP code",
            }

        settings.otp_enabled = False
        settings.otp_secret = None
        settings.otp_confirmed_at = None
        self.db.commit()

        audit_event(
            action="OTP_DISABLED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
        )

        return {
            "ok": True,
        }

    def verify_login_code(self, user: User, code: str | None) -> bool:
        settings = self.get_or_create_settings(user)

        if not settings.otp_enabled:
            return True

        if self.is_locked(user):
            audit_event(
                action="OTP_LOGIN_LOCKED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
                metadata={
                    "retry_after_seconds": self.get_lock_ttl(user),
                },
            )
            return False

        if not settings.otp_secret or not code:
            self.register_failed_attempt(user)

            audit_event(
                action="OTP_LOGIN_FAILED",
                entity_type="user",
                entity_id=user.id,
                entity_name=user.username,
                metadata={
                    "reason": "missing_code",
                },
            )

            return False

        clean_code = code.strip()

        totp_valid = pyotp.TOTP(settings.otp_secret).verify(
            clean_code,
            valid_window=1,
        )

        if totp_valid:
            self.reset_attempts(user)
            return True

        backup_valid = self.verify_backup_code(settings, clean_code)

        if backup_valid:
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
            metadata={
                "reason": "invalid_code",
            },
        )

        return False
    
    def generate_backup_codes(self) -> list[str]:
        return [
            f"{secrets.token_hex(4)}-{secrets.token_hex(4)}"
            for _ in range(10)
        ]


    def hash_backup_code(self, code: str) -> str:
        return hashlib.sha256(code.strip().lower().encode("utf-8")).hexdigest()


    def store_backup_codes(self, settings: UserSecuritySettings, codes: list[str]) -> None:
        settings.backup_codes_hash = json.dumps([
            self.hash_backup_code(code)
            for code in codes
        ])

    def verify_backup_code(self, settings: UserSecuritySettings, code: str) -> bool:
        if not settings.backup_codes_hash:
            return False

        try:
            hashes = json.loads(settings.backup_codes_hash)
        except Exception:
            return False

        code_hash = self.hash_backup_code(code)

        if code_hash not in hashes:
            return False

        hashes.remove(code_hash)
        settings.backup_codes_hash = json.dumps(hashes)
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
            valkey_client.expire(attempts_key, settings.TWO_FACTOR_ATTEMPTS_WINDOW_SECONDS)

        if current >= settings.TWO_FACTOR_MAX_ATTEMPTS:
            valkey_client.setex(self.get_lock_key(user.id), settings.TWO_FACTOR_LOCK_SECONDS, "1")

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