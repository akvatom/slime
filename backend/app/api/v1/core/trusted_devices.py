from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.audit import audit_event
from app.core.db import get_db
from app.models.core.user import User
from app.schemas.core.trusted_device import TrustedDeviceRead
from app.services.core.trusted_device_service import (
    TRUSTED_DEVICE_COOKIE,
    TrustedDeviceService,
)

router = APIRouter(prefix="/account/trusted-devices", tags=["trusted-devices"])


@router.get("", response_model=list[TrustedDeviceRead])
def list_trusted_devices(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    current_token = request.cookies.get(TRUSTED_DEVICE_COOKIE)
    return TrustedDeviceService(db).list_devices(current_user, current_token)


@router.delete("/{device_id}")
def revoke_trusted_device(
    device_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    deleted = TrustedDeviceService(db).revoke_device(current_user, device_id)

    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Trusted device not found",
        )

    audit_event(
        action="TRUSTED_DEVICE_REVOKED",
        entity_type="trusted_device",
        entity_id=device_id,
        entity_name=current_user.username,
    )

    return {"detail": "Trusted device revoked"}


@router.delete("")
def revoke_all_trusted_devices(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    count = TrustedDeviceService(db).revoke_all_devices(current_user)

    audit_event(
        action="TRUSTED_DEVICES_REVOKED_ALL",
        entity_type="trusted_device",
        entity_name=current_user.username,
        metadata={"count": count},
    )

    return {
        "detail": "Trusted devices revoked",
        "count": count,
    }