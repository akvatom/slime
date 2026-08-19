import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from sqlalchemy.orm import Session

from app.core.audit import audit_event
from app.models.core.telegram_account import TelegramAccount
from app.models.core.telegram_link_session import TelegramLinkSession
from app.services.core.employee_webapp_service import EmployeeWebAppService
from app.models.core.user import User

LINK_TTL_MINUTES = 10


class TelegramLinkService:
    def __init__(self, db: Session):
        self.db = db

    def get_status(self, user: User) -> dict:
        account = (
            self.db.query(TelegramAccount)
            .filter(TelegramAccount.user_id == user.id)
            .first()
        )

        pending = (
            self.db.query(TelegramLinkSession)
            .filter(
                TelegramLinkSession.user_id == user.id,
                TelegramLinkSession.status.in_(["awaiting_contact", "awaiting_code", "pending"]),
                TelegramLinkSession.expires_at > datetime.now(UTC),
            )
            .order_by(TelegramLinkSession.id.desc())
            .first()
        )

        return {
            "telegram_linked": bool(account and account.is_verified),
            "telegram_username": account.telegram_username if account else None,
            "telegram_phone": account.phone_number if account else None,
            "telegram_user_id": account.telegram_user_id if account else None,
            "pending": bool(pending),
            "code": pending.code if pending else None,
            "link_step": pending.status if pending else None,
            "contact_verified": bool(pending and pending.contact_verified_at),
            "expires_at": pending.expires_at.isoformat() if pending and pending.expires_at else None,
        }

    def start_link(self, user: User, phone_number: str) -> dict:
        phone_number = self.normalize_phone(phone_number)
        if len(phone_number) < 8:
            raise ValueError("Phone number is too short")

        self.cancel_pending_sessions(user.id)
        code = secrets.token_urlsafe(8)

        session = TelegramLinkSession(
            user_id=user.id,
            phone_number=phone_number,
            code=code,
            status="awaiting_contact",
            expires_at=datetime.now(UTC) + timedelta(minutes=LINK_TTL_MINUTES),
            metadata_json={"flow": "contact_then_code"},
        )

        self.db.add(session)
        self.db.commit()
        self.db.refresh(session)

        audit_event(
            action="TELEGRAM_LINK_STARTED",
            entity_type="telegram_link",
            entity_id=session.id,
            entity_name=user.username,
            metadata={
                "user_id": user.id,
                "phone_number": phone_number,
                "link_flow": "contact_then_code",
            },
        )

        return self.get_status(user)

    def cancel_pending_sessions(self, user_id: int) -> None:
        sessions = (
            self.db.query(TelegramLinkSession)
            .filter(
                TelegramLinkSession.user_id == user_id,
                TelegramLinkSession.status.in_(["awaiting_contact", "awaiting_code", "pending"]),
            )
            .all()
        )
        for session in sessions:
            session.status = "cancelled"

    def cancel_link(self, user: User) -> dict:
        self.cancel_pending_sessions(user.id)
        self.db.commit()

        audit_event(
            action="TELEGRAM_LINK_CANCELLED",
            entity_type="telegram_link",
            entity_name=user.username,
            metadata={"user_id": user.id},
        )

        return self.get_status(user)

    def unlink(self, user: User) -> dict:
        account = (
            self.db.query(TelegramAccount)
            .filter(TelegramAccount.user_id == user.id)
            .first()
        )

        if account:
            metadata = {
                "user_id": user.id,
                "telegram_user_id": account.telegram_user_id,
                "telegram_username": account.telegram_username,
                "phone_number": account.phone_number,
            }
            account.telegram_user_id = None
            account.telegram_username = None
            account.phone_number = None
            account.is_verified = False
            account.verified_at = None
            EmployeeWebAppService.revoke_employee_webapp_devices(
                db=self.db,
                user_id=user.id,
                reason="telegram_account_unlinked",
            )
            audit_event(
                action="TELEGRAM_ACCOUNT_UNLINKED",
                entity_type="telegram_account",
                entity_id=account.id,
                entity_name=user.username,
                metadata=metadata,
            )

        self.cancel_pending_sessions(user.id)
        self.db.commit()
        return self.get_status(user)


    def unlink_webapp_device(self, user: User) -> dict:
        revoked = EmployeeWebAppService.revoke_employee_webapp_devices(
            db=self.db,
            user_id=user.id,
            reason="browser_account_device_unlink",
        )

        audit_event(
            action="TELEGRAM_WEBAPP_DEVICE_UNLINKED",
            entity_type="employee_webapp_session",
            entity_name=user.username,
            metadata={"user_id": user.id, "revoked_sessions": revoked},
        )

        return self.get_status(user)

    def handle_system_bot_update(self, update: dict) -> dict:
        message = update.get("message") or {}
        if not message:
            return {"status": "ignored", "reason": "message not found"}

        telegram_user = message.get("from") or {}
        telegram_user_id = telegram_user.get("id")
        if not telegram_user_id:
            return {"status": "ignored", "reason": "telegram user id not found"}

        if message.get("contact"):
            return self.handle_contact(message, telegram_user)

        text = (message.get("text") or "").strip()
        if text.startswith("/start"):
            code = self.extract_code(text)
            if code:
                return self.handle_code(code, telegram_user)
            return {
                "status": "ask_contact",
                "telegram_user_id": str(telegram_user_id),
                "message": "Нажми кнопку ниже и поделись своим контактом. После этого я попрошу код с сайта Slime.",
            }

        code = self.extract_code(text)
        if code:
            return self.handle_code(code, telegram_user)

        return {
            "status": "ask_start",
            "telegram_user_id": str(telegram_user_id),
            "message": "Открой привязку на странице аккаунта Slime, затем отправь /start и поделись контактом.",
        }

    def handle_contact(self, message: dict, telegram_user: dict) -> dict:
        telegram_user_id = str(telegram_user.get("id"))
        contact = message.get("contact") or {}
        contact_user_id = contact.get("user_id")

        if str(contact_user_id or "") != telegram_user_id:
            audit_event(
                action="TELEGRAM_CONTACT_REJECTED",
                entity_type="telegram_link",
                metadata={
                    "reason": "contact_user_id_mismatch",
                    "telegram_user_id": telegram_user_id,
                    "contact_user_id": str(contact_user_id or ""),
                },
            )
            return {
                "status": "contact_rejected",
                "reason": "contact_user_id_mismatch",
                "message": "Можно отправить только свой собственный контакт через кнопку Telegram.",
            }

        phone_number = self.normalize_phone(contact.get("phone_number") or "")
        if not phone_number:
            return {
                "status": "contact_rejected",
                "reason": "phone_empty",
                "message": "В контакте нет номера телефона. Запусти привязку на сайте ещё раз.",
            }

        session = self.find_session_by_phone(phone_number)
        if not session:
            return {
                "status": "contact_rejected",
                "reason": "link_session_not_found",
                "message": "Не нашёл активную привязку для этого номера. Проверь номер на странице аккаунта Slime и начни привязку заново.",
            }

        session.telegram_user_id = telegram_user_id
        session.telegram_username = telegram_user.get("username")
        session.telegram_first_name = telegram_user.get("first_name")
        session.telegram_last_name = telegram_user.get("last_name")
        session.contact_user_id = str(contact_user_id)
        session.contact_verified_at = datetime.now(UTC)
        session.status = "awaiting_code"
        session.metadata_json = {
            **(session.metadata_json or {}),
            "contact": {
                "phone_number": phone_number,
                "first_name": contact.get("first_name"),
                "last_name": contact.get("last_name"),
                "user_id": str(contact_user_id),
            },
        }

        self.db.commit()

        audit_event(
            action="TELEGRAM_CONTACT_VERIFIED",
            entity_type="telegram_link",
            entity_id=session.id,
            metadata={
                "user_id": session.user_id,
                "telegram_user_id": telegram_user_id,
                "telegram_username": session.telegram_username,
                "phone_number": phone_number,
            },
        )

        return {
            "status": "ask_code",
            "user_id": session.user_id,
            "telegram_user_id": telegram_user_id,
            "message": "Контакт подтверждён. Теперь отправь код привязки со страницы аккаунта Slime.",
        }

    def handle_code(self, code: str, telegram_user: dict) -> dict:
        telegram_user_id = str(telegram_user.get("id"))
        session = (
            self.db.query(TelegramLinkSession)
            .filter(
                TelegramLinkSession.code == code,
                TelegramLinkSession.status.in_(["awaiting_code", "awaiting_contact", "pending"]),
                TelegramLinkSession.expires_at > datetime.now(UTC),
            )
            .first()
        )

        if not session:
            return {"status": "code_rejected", "reason": "link_session_not_found_or_expired"}

        if not session.contact_verified_at or not session.telegram_user_id:
            return {
                "status": "ask_contact",
                "reason": "contact_required_first",
                "message": "Сначала поделись своим контактом через кнопку Telegram, затем отправь код.",
            }

        if str(session.telegram_user_id) != telegram_user_id:
            audit_event(
                action="TELEGRAM_LINK_CODE_REJECTED",
                entity_type="telegram_link",
                entity_id=session.id,
                metadata={
                    "reason": "telegram_user_mismatch",
                    "expected_telegram_user_id": session.telegram_user_id,
                    "actual_telegram_user_id": telegram_user_id,
                },
            )
            return {"status": "code_rejected", "reason": "telegram_user_mismatch"}

        return self.confirm_session(session, telegram_user)

    def confirm_session(self, session: TelegramLinkSession, telegram_user: dict) -> dict:
        telegram_user_id = str(telegram_user.get("id"))

        existing_telegram_account = (
            self.db.query(TelegramAccount)
            .filter(TelegramAccount.telegram_user_id == telegram_user_id)
            .first()
        )

        if existing_telegram_account and existing_telegram_account.user_id != session.user_id:
            existing_telegram_account.telegram_user_id = None
            existing_telegram_account.is_verified = False
            existing_telegram_account.verified_at = None

        account = (
            self.db.query(TelegramAccount)
            .filter(TelegramAccount.user_id == session.user_id)
            .first()
        )

        if not account:
            account = TelegramAccount(user_id=session.user_id)
            self.db.add(account)

        account.telegram_user_id = telegram_user_id
        account.telegram_username = session.telegram_username or telegram_user.get("username")
        account.phone_number = session.phone_number
        account.is_verified = True
        account.verified_at = datetime.now(UTC)

        session.status = "confirmed"

        self.db.commit()
        self.db.refresh(account)

        audit_event(
            action="TELEGRAM_ACCOUNT_LINKED",
            entity_type="telegram_account",
            entity_id=account.id,
            metadata={
                "user_id": session.user_id,
                "telegram_user_id": telegram_user_id,
                "telegram_username": account.telegram_username,
                "phone_number": account.phone_number,
                "link_flow": "contact_then_code",
            },
        )

        return {
            "status": "linked",
            "user_id": session.user_id,
            "telegram_user_id": telegram_user_id,
            "telegram_username": account.telegram_username,
        }

    def find_session_by_phone(self, phone_number: str) -> TelegramLinkSession | None:
        normalized = self.normalize_phone(phone_number)
        active = (
            self.db.query(TelegramLinkSession)
            .filter(
                TelegramLinkSession.status.in_(["awaiting_contact", "awaiting_code", "pending"]),
                TelegramLinkSession.expires_at > datetime.now(UTC),
            )
            .order_by(TelegramLinkSession.id.desc())
            .all()
        )

        for session in active:
            if self.normalize_phone(session.phone_number) == normalized:
                return session

        return None

    @staticmethod
    def normalize_phone(value: str) -> str:
        # Telegram contact phone numbers often come without '+', while users usually type '+998...'.
        # Store and compare digits only so the website phone and Telegram contact match reliably.
        return re.sub(r"\D+", "", (value or "").strip())

    @staticmethod
    def extract_code(text: str) -> str | None:
        if not text:
            return None

        if text.startswith("/start"):
            parts = text.split(maxsplit=1)
            if len(parts) == 2:
                return parts[1].strip()
            return None

        match = re.search(r"[A-Za-z0-9_-]{8,64}", text)
        return match.group(0) if match else None
