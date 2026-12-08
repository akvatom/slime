from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.audit import audit_event
from app.core.db import get_db
from app.core.permissions_cache import get_user_permissions
from app.core.security import hash_password, verify_password
from app.models.core.employee_webapp_session import EmployeeWebAppSession
from app.models.core.telegram_account import TelegramAccount
from app.models.core.user import User
from app.schemas.core.account import (
    AccountPasswordChangeRequest,
    AccountPreferencesRead,
    AccountPreferencesUpdate,
    AccountSecurityRead,
)
from app.services.core.two_factor_service import TwoFactorService
from app.services.core.trusted_device_service import TrustedDeviceService
from app.services.core.valkey_token_service import ValkeyTokenService

router = APIRouter(prefix="/account", tags=["account"])


@router.get("/security", response_model=AccountSecurityRead)
def get_account_security(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    flags = get_user_permissions(db, current_user)
    geo_required = "geo_required" in flags
    telegram_account = (
        db.query(TelegramAccount)
        .filter(
            TelegramAccount.user_id == current_user.id,
            TelegramAccount.is_verified.is_(True),
        )
        .first()
    )

    active_webapp_device_count = (
        db.query(EmployeeWebAppSession)
        .filter(
            EmployeeWebAppSession.user_id == current_user.id,
            EmployeeWebAppSession.scope == "employee_webapp",
            EmployeeWebAppSession.status == "active",
        )
        .filter(
            (EmployeeWebAppSession.expires_at.is_(None))
            | (EmployeeWebAppSession.expires_at > datetime.now(UTC))
        )
        .count()
    )

    return {
        "user_id": current_user.id,
        "username": current_user.username,
        "full_name": current_user.full_name,
        "role": current_user.role.name if current_user.role else None,
        "flags": flags,
        "geo_required": geo_required,
        "telegram_linked": bool(telegram_account),
        "telegram_username": telegram_account.telegram_username if telegram_account else None,
        "telegram_phone": telegram_account.phone_number if telegram_account else None,
        "telegram_user_id": telegram_account.telegram_user_id if telegram_account else None,
        "qr_login_available": bool(telegram_account),
        "telegram_webapp_device_bound": active_webapp_device_count > 0,
        "telegram_webapp_device_count": active_webapp_device_count,
    }


@router.get("/preferences", response_model=AccountPreferencesRead)
def get_account_preferences(
    current_user: User = Depends(get_current_user),
):
    return {"language": getattr(current_user, "language", None) or "ru"}


@router.put("/preferences", response_model=AccountPreferencesRead)
def update_account_preferences(
    data: AccountPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_user.language = data.language
    db.commit()
    db.refresh(current_user)

    audit_event(
        action="ACCOUNT_LANGUAGE_CHANGED",
        entity_type="user",
        entity_id=current_user.id,
        entity_name=current_user.username,
        metadata={"language": current_user.language},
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

    revoked_sessions = ValkeyTokenService().revoke_all_user_sessions(current_user.id)
    revoked_devices = TrustedDeviceService(db).revoke_all_devices(current_user)

    audit_event(
        action="ACCOUNT_PASSWORD_CHANGED",
        entity_type="user",
        entity_id=current_user.id,
        entity_name=current_user.username,
        metadata={
            "two_factor_verified": True,
            "revoked_sessions": revoked_sessions,
            "revoked_trusted_devices": revoked_devices,
        },
    )

    return {"detail": "Password changed"}
