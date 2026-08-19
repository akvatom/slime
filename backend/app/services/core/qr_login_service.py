import secrets
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.core.audit import audit_event
from app.core.config import settings
from app.core.geo_policy import require_geo_if_role_requires_it
from app.models.core.qr_login_session import QrLoginSession
from app.models.core.telegram_account import TelegramAccount
from app.models.core.user import User

QR_LOGIN_TTL_SECONDS = 30


class QrLoginService:
    def __init__(self, db: Session):
        self.db = db

    def create_challenge(self, request) -> dict:
        code = secrets.token_urlsafe(18)
        expires_at = datetime.now(UTC) + timedelta(seconds=QR_LOGIN_TTL_SECONDS)

        item = QrLoginSession(
            code=code,
            status="pending",
            expires_at=expires_at,
            ip_address=request.client.host if request.client else None,
            user_agent=request.headers.get("user-agent"),
        )

        self.db.add(item)
        self.db.commit()
        self.db.refresh(item)

        webapp_base = (settings.TELEGRAM_WEBAPP_URL or settings.FRONTEND_URL or "").rstrip("/")
        qr_payload = f"{webapp_base}/employee-webapp?qr={code}" if webapp_base else code

        return {
            "code": code,
            "qr_payload": qr_payload,
            "expires_at": expires_at.isoformat(),
            "ttl_seconds": QR_LOGIN_TTL_SECONDS,
        }

    def get_session(self, code: str) -> QrLoginSession | None:
        return (
            self.db.query(QrLoginSession)
            .filter(QrLoginSession.code == code)
            .first()
        )

    def expire_if_needed(self, item: QrLoginSession) -> None:
        if item.status == "pending" and item.expires_at <= datetime.now(UTC):
            item.status = "expired"
            self.db.commit()

    def approve_by_telegram_user(
        self,
        code: str,
        telegram_user_id: str,
        metadata: dict | None = None,
        geo: dict | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
        employee_webapp_session_id: str | None = None,
    ) -> QrLoginSession:
        item = self.get_session(code)

        if not item:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="QR code not found")

        self.expire_if_needed(item)

        if item.status != "pending":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=f"QR code is {item.status}")

        account = (
            self.db.query(TelegramAccount)
            .filter(
                TelegramAccount.telegram_user_id == str(telegram_user_id),
                TelegramAccount.is_verified.is_(True),
            )
            .first()
        )

        if not account:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Telegram account is not linked")

        user = self.db.query(User).filter(User.id == account.user_id).first()
        if not user or not user.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Linked user is inactive")

        require_geo_if_role_requires_it(
            self.db,
            user,
            geo,
            action="QR login approval",
        )

        approval_metadata = {
            "telegram_user_id": str(telegram_user_id),
            "employee_webapp_session_id": employee_webapp_session_id,
            "webapp": metadata or {},
            "geo": geo,
            "ip_address": ip_address,
            "user_agent": user_agent,
            "approved_via": "telegram_webapp_qr_scan",
        }

        item.status = "approved"
        item.user_id = account.user_id
        item.approved_by_telegram_user_id = str(telegram_user_id)
        item.approved_ip_address = ip_address
        item.approved_user_agent = user_agent
        item.approval_metadata_json = approval_metadata
        item.approved_at = datetime.now(UTC)

        self.db.commit()
        self.db.refresh(item)

        audit_event(
            action="QR_LOGIN_APPROVED",
            entity_type="qr_login",
            entity_id=item.id,
            metadata={"user_id": account.user_id, **approval_metadata},
        )

        return item

    def consume_if_approved(self, code: str) -> tuple[QrLoginSession, User | None]:
        item = self.get_session(code)

        if not item:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="QR code not found")

        self.expire_if_needed(item)
        self.db.refresh(item)

        if item.status != "approved":
            return item, None

        user = (
            self.db.query(User)
            .options(joinedload(User.role))
            .filter(User.id == item.user_id)
            .first()
        )

        if not user or not user.is_active:
            item.status = "expired"
            self.db.commit()
            return item, None

        item.status = "used"
        item.used_at = datetime.now(UTC)
        self.db.commit()
        self.db.refresh(item)

        return item, user
