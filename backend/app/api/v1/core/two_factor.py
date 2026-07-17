from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.core.user import User
from app.schemas.core.two_factor import (
    TwoFactorConfirmRequest,
    TwoFactorDisableRequest,
    TwoFactorSetupRead,
    TwoFactorStatusRead,
)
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
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return TwoFactorService(db).setup(current_user)


@router.post("/confirm")
def confirm_2fa(
    data: TwoFactorConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = TwoFactorService(db).confirm(current_user, data.code)

    if not result["ok"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result["error"],
        )

    return {
            "detail": "2FA enabled",
            "backup_codes": result.get("backup_codes", []),
        }


@router.post("/disable")
def disable_2fa(
    data: TwoFactorDisableRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    result = TwoFactorService(db).disable(current_user, data.code)

    if not result["ok"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=result["error"],
        )

    return {"detail": "2FA disabled"}

@router.post("/backup-codes/regenerate")
def regenerate_backup_codes(
    data: TwoFactorConfirmRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service = TwoFactorService(db)

    if not service.verify_login_code(current_user, data.code):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP code",
        )

    settings = service.get_or_create_settings(current_user)
    codes = service.generate_backup_codes()
    service.store_backup_codes(settings, codes)
    db.commit()

    return {"codes": codes}