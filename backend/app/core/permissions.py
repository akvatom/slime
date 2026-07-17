from fastapi import Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.permissions_cache import get_user_permissions
from app.core.audit import audit_event

def require_flag(flag_code: str):
    def checker(
        current_user=Depends(get_current_user),
        db: Session = Depends(get_db),
    ):
        user_flags = get_user_permissions(db, current_user)

        if flag_code not in user_flags:
            audit_event(
                action="PERMISSION_DENIED",
                entity_type="permission",
                entity_name=flag_code,
                metadata={
                    "required_flag": flag_code,
                    "user_id": current_user.id,
                    "username": current_user.username,
                    "role_id": current_user.role_id,
                },
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Not enough permissions",
            )

        return current_user

    return checker