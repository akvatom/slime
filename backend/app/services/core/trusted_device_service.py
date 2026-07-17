import hashlib
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.core.trusted_device import TrustedDevice
from app.models.core.user import User


TRUSTED_DEVICE_COOKIE = settings.TRUSTED_DEVICE_COOKIE_NAME

def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class TrustedDeviceService:
    def __init__(self, db: Session):
        self.db = db

    def verify_device(self, user: User, token: str | None) -> bool:
        if not token:
            return False

        token_hash = hash_token(token)

        device = (
            self.db.query(TrustedDevice)
            .filter(
                TrustedDevice.user_id == user.id,
                TrustedDevice.token_hash == token_hash,
                TrustedDevice.is_active.is_(True),
                TrustedDevice.expires_at > datetime.now(UTC),
            )
            .first()
        )

        if not device:
            return False

        device.last_used_at = datetime.now(UTC)
        self.db.commit()

        return True

    def create_device(
        self,
        user: User,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> tuple[str, TrustedDevice]:
        token = secrets.token_urlsafe(48)

        device = TrustedDevice(
            user_id=user.id,
            token_hash=hash_token(token),
            user_agent=user_agent,
            ip_address=ip_address,
            name="Trusted browser",
            expires_at=datetime.now(UTC) + timedelta(days=settings.TRUSTED_DEVICE_DAYS),
        )

        self.db.add(device)
        self.db.commit()
        self.db.refresh(device)

        return token, device
    
    def list_devices(self, user: User, current_token: str | None = None) -> list[dict]:
        current_hash = hash_token(current_token) if current_token else None

        devices = (
            self.db.query(TrustedDevice)
            .filter(
                TrustedDevice.user_id == user.id,
                TrustedDevice.is_active.is_(True),
            )
            .order_by(TrustedDevice.last_used_at.desc().nullslast())
            .all()
        )

        return [
            {
                "id": device.id,
                "name": device.name,
                "user_agent": device.user_agent,
                "ip_address": device.ip_address,
                "is_active": device.is_active,
                "created_at": device.created_at.isoformat() if device.created_at else None,
                "last_used_at": device.last_used_at.isoformat() if device.last_used_at else None,
                "expires_at": device.expires_at.isoformat() if device.expires_at else None,
                "is_current": bool(current_hash and device.token_hash == current_hash),
            }
            for device in devices
        ]

    def revoke_device(self, user: User, device_id: int) -> bool:
        device = (
            self.db.query(TrustedDevice)
            .filter(
                TrustedDevice.id == device_id,
                TrustedDevice.user_id == user.id,
                TrustedDevice.is_active.is_(True),
            )
            .first()
        )

        if not device:
            return False

        device.is_active = False
        self.db.commit()
        return True

    def revoke_all_devices(self, user: User) -> int:
        devices = (
            self.db.query(TrustedDevice)
            .filter(
                TrustedDevice.user_id == user.id,
                TrustedDevice.is_active.is_(True),
            )
            .all()
        )

        count = 0

        for device in devices:
            device.is_active = False
            count += 1

        self.db.commit()
        return count    