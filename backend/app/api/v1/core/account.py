from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.audit import audit_event
from app.core.db import get_db
from app.core.permissions_cache import get_user_permissions
from app.core.security import hash_password, verify_password
from app.models.core.user import User
from app.schemas.core.account import (
    AccountPasswordChangeRequest,
    AccountPreferencesRead,
    AccountPreferencesUpdate,
    AccountSecurityRead,
)
from app.services.core.two_factor_service import TwoFactorService

router = APIRouter(prefix="/account", tags=["account"])


@router.get("/security", response_model=AccountSecurityRead)
def get_account_security(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return {
        "user_id": current_user.id,
        "username": current_user.username,
        "full_name": current_user.full_name,
        "role": current_user.role.name if current_user.role else None,
        "flags": get_user_permissions(db, current_user),
    }


@router.get("/preferences", response_model=AccountPreferencesRead)
def get_account_preferences(
    current_user: User = Depends(get_current_user),
):
    return {"language": current_user.language or "ru"}


@router.put("/preferences", response_model=AccountPreferencesRead)
def update_account_preferences(
    data: AccountPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    old_language = current_user.language or "ru"
    current_user.language = data.language
    db.commit()
    db.refresh(current_user)

    if old_language != data.language:
        audit_event(
            action="ACCOUNT_LANGUAGE_CHANGED",
            entity_type="user",
            entity_id=current_user.id,
            entity_name=current_user.username,
            metadata={"from": old_language, "to": data.language},
        )

    return {"language": current_user.language}


@router.post("/password")
def change_account_password(
    data: AccountPasswordChangeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    two_factor = TwoFactorService(db)
    settings = two_factor.get_or_create_settings(current_user)

    if not settings.otp_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Enable 2FA before changing your password",
        )

    if not verify_password(data.current_password, current_user.password_hash):
        audit_event(
            action="ACCOUNT_PASSWORD_CHANGE_FAILED",
            entity_type="user",
            entity_id=current_user.id,
            entity_name=current_user.username,
            metadata={"reason": "invalid_current_password"},
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is invalid",
        )

    if verify_password(data.new_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the current password",
        )

    if not two_factor.verify_login_code(current_user, data.otp_code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 2FA code",
        )

    current_user.password_hash = hash_password(data.new_password)
    db.commit()

    audit_event(
        action="ACCOUNT_PASSWORD_CHANGED",
        entity_type="user",
        entity_id=current_user.id,
        entity_name=current_user.username,
        metadata={"two_factor_verified": True},
    )

    return {"detail": "Password changed"}
