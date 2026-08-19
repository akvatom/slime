from sqlalchemy.orm import Session

from app.core.security import verify_password
from app.models.core.role_flag import RoleFlag
from app.models.core.user import User
from app.schemas.core.auth import LoginRequest
from app.services.core.user_service import UserService
from app.core.permissions_cache import get_user_permissions

class AuthService:
    def __init__(self, db: Session):
        self.db = db
        self.user_service = UserService(db)

    def authenticate(self, data: LoginRequest) -> User | None:
        user = self.user_service.get_by_username(data.username)
        if not user:
            return None

        if not user.is_active:
            return None

        if not verify_password(data.password, user.password_hash):
            return None

        return user

    def get_user_flags(self, user: User) -> list[str]:
        return get_user_permissions(self.db, user)

    def build_current_user_payload(self, user: User) -> dict:
        role_name = user.role.name if user.role else None
        flags = self.get_user_flags(user)

        return {
            "id": user.id,
            "full_name": user.full_name,
            "username": user.username,
            "is_active": user.is_active,
            "role_id": user.role_id,
            "role": role_name,
            "role_parent_id": user.role.parent_id if user.role else None,
            "language": getattr(user, "language", None) or "ru",
            "flags": flags,
        }