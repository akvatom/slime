from sqlalchemy.orm import Session, joinedload

from app.core.security import hash_password
from app.models.core.user import User
from app.models.core.employee_webapp_custom_section import EmployeeWebAppCustomSection
from app.models.core.employee_webapp_session import EmployeeWebAppSession
from app.models.core.file_storage import CoreFile
from app.models.core.qr_login_session import QrLoginSession
from app.models.core.telegram_account import TelegramAccount
from app.models.core.telegram_link_session import TelegramLinkSession
from app.models.core.trusted_device import TrustedDevice
from app.models.core.user_security_settings import UserSecuritySettings
from app.schemas.core.user import UserCreate, UserUpdate
from app.core.audit import audit_event
from app.core.permissions_cache import clear_permissions_cache
from app.services.core.trusted_device_service import TrustedDeviceService
from app.services.core.valkey_token_service import ValkeyTokenService

class UserService:
    def __init__(self, db: Session):
        self.db = db

    def get_all(self, role_ids: set[int] | None = None) -> list[User]:
        query = self.db.query(User).options(joinedload(User.role))
        if role_ids is not None:
            if not role_ids:
                return []
            query = query.filter(User.role_id.in_(role_ids))
        return query.order_by(User.id.asc()).all()

    def get_by_id(self, user_id: int) -> User | None:
        return (
            self.db.query(User)
            .options(joinedload(User.role))
            .filter(User.id == user_id)
            .first()
        )

    def get_by_username(self, username: str) -> User | None:
        return (
            self.db.query(User)
            .options(joinedload(User.role))
            .filter(User.username == username)
            .first()
        )

    def create(self, data: UserCreate) -> User:
        user = User(
            full_name=data.full_name,
            username=data.username,
            password_hash=hash_password(data.password),
            is_active=data.is_active,
            role_id=data.role_id,
        )
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        clear_permissions_cache()
        audit_event(
            action="USER_CREATED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
            new_data={
                "id": user.id,
                "username": user.username,
                "full_name": user.full_name,
                "role_id": user.role_id,
                "is_active": user.is_active,
            },
        )
        return self.get_by_id(user.id)

    def update(self, user_id: int, data: UserUpdate) -> User | None:
        user = self.db.query(User).filter(User.id == user_id).first()
        if not user:
            return None
        
        old_data = {
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role_id": user.role_id,
            "is_active": user.is_active,
        }

        if data.full_name is not None:
            user.full_name = data.full_name

        if data.username is not None:
            user.username = data.username

        password_changed = data.password is not None
        if password_changed:
            user.password_hash = hash_password(data.password)

        if data.is_active is not None:
            user.is_active = data.is_active

        if data.role_id is not None:
            user.role_id = data.role_id

        self.db.commit()
        self.db.refresh(user)
        if password_changed:
            ValkeyTokenService().revoke_all_user_sessions(user.id)
            TrustedDeviceService(self.db).revoke_all_devices(user)
        clear_permissions_cache()
        audit_event(
            action="USER_UPDATED",
            entity_type="user",
            entity_id=user.id,
            entity_name=user.username,
            old_data=old_data,
            new_data={
                "id": user.id,
                "username": user.username,
                "full_name": user.full_name,
                "role_id": user.role_id,
                "is_active": user.is_active,
            },
        )
        return self.get_by_id(user.id)
    

    def _detach_or_delete_user_owned_rows(self, user_id: int) -> None:
        """Remove or detach rows that point to users.id before deleting a user.

        Some security/link tables contain sensitive user-bound data and should be
        deleted together with the user. Historical/runtime rows that can remain
        useful for diagnostics are detached by setting their nullable user FK to
        NULL. This keeps DELETE /users/{id} from failing on FK constraints while
        preserving non-sensitive history.
        """
        self.db.query(UserSecuritySettings).filter(
            UserSecuritySettings.user_id == user_id,
        ).delete(synchronize_session=False)

        self.db.query(TrustedDevice).filter(
            TrustedDevice.user_id == user_id,
        ).delete(synchronize_session=False)

        self.db.query(TelegramAccount).filter(
            TelegramAccount.user_id == user_id,
        ).delete(synchronize_session=False)

        self.db.query(TelegramLinkSession).filter(
            TelegramLinkSession.user_id == user_id,
        ).delete(synchronize_session=False)

        self.db.query(QrLoginSession).filter(
            QrLoginSession.user_id == user_id,
        ).update({QrLoginSession.user_id: None}, synchronize_session=False)

        self.db.query(EmployeeWebAppSession).filter(
            EmployeeWebAppSession.user_id == user_id,
        ).update({EmployeeWebAppSession.user_id: None}, synchronize_session=False)

        self.db.query(EmployeeWebAppCustomSection).filter(
            EmployeeWebAppCustomSection.created_by_id == user_id,
        ).update({EmployeeWebAppCustomSection.created_by_id: None}, synchronize_session=False)

        self.db.query(CoreFile).filter(
            CoreFile.created_by_user_id == user_id,
        ).update({CoreFile.created_by_user_id: None}, synchronize_session=False)

    def delete(self, user_id: int) -> bool:
        user = self.db.query(User).filter(User.id == user_id).first()
        if not user:
            return False
        
        old_data = {
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role_id": user.role_id,
            "is_active": user.is_active,
        }

        self._detach_or_delete_user_owned_rows(user_id)
        self.db.delete(user)
        self.db.commit()
        clear_permissions_cache()
        audit_event(
            action="USER_DELETED",
            entity_type="user",
            entity_id=old_data["id"],
            entity_name=old_data["username"],
            old_data=old_data,
        )
        return True