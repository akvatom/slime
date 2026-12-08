from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.core.rate_limit import rate_limit_by_user
from app.core.security import verify_password
from app.models.core.user import User
from app.schemas.core.two_factor import (
    TwoFactorConfirmRequest,
    TwoFactorDisableRequest,
    TwoFactorSetupRequest,
    TwoFactorSetupRead,
    TwoFactorStatusRead,
)
from app.services.core.trusted_device_service import TrustedDeviceService
from app.services.core.two_factor_service import TwoFactorService

router = APIRouter(prefix="/account/2fa", tags=["account-2fa"])


@router.get("/status", response_model=TwoFactorStatusRead)
def get_2fa_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return TwoFactorService(db).get_status(current_user)


@router.post("/setup", response_model=TwoFactorSetupRead)
def setup_2fa(
    data: TwoFactorSetupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_by_user("account_2fa_setup", group="danger")),
):
    if not verify_password(data.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is invalid",
        )

    service = TwoFactorService(db)
    current_settings = service.get_or_create_settings(current_user)
    if current_settings.otp_enabled:
        if not data.current_code or not service.verify_login_code(
            current_user,
            data.current_code,
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current 2FA code is invalid",
            )

    return service.setup(current_user)


@router.post("/confirm")
def confirm_2fa(
    data: TwoFactorConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_by_user("account_2fa_confirm", group="danger")),
):
    result = TwoFactorService(db).confirm(current_user, data.code)
    if not result["ok"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result["error"],
        )

    revoked_devices = 0
    if result.get("replaced"):
        revoked_devices = TrustedDeviceService(db).revoke_all_devices(current_user)

    return {
        "detail": "2FA enabled",
        "backup_codes": result.get("backup_codes", []),
        "revoked_trusted_devices": revoked_devices,
    }


@router.post("/disable")
def disable_2fa(
    data: TwoFactorDisableRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_by_user("account_2fa_disable", group="danger")),
):
    if not verify_password(data.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is invalid",
        )

    result = TwoFactorService(db).disable(current_user, data.code)
    if not result["ok"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result["error"],
        )

    revoked_devices = TrustedDeviceService(db).revoke_all_devices(current_user)
    return {
        "detail": "2FA disabled",
        "revoked_trusted_devices": revoked_devices,
    }


@router.post("/backup-codes/regenerate")
def regenerate_backup_codes(
    data: TwoFactorConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _: None = Depends(rate_limit_by_user("account_2fa_backup_codes", group="danger")),
):
    service = TwoFactorService(db)
    if not service.verify_login_code(current_user, data.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP code",
        )

    user_settings = service.get_or_create_settings(current_user)
    codes = service.generate_backup_codes()
    service.store_backup_codes(user_settings, codes)
    db.commit()
    return {"codes": codes}
