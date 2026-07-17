from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_db
from app.core.permissions import require_flag
from app.models.core.user import User
from app.schemas.core.credential import (
    CredentialCreate,
    CredentialOut,
    CredentialUpdate,
)
from app.services.core.credential_service import CredentialService


router = APIRouter(prefix="/credentials", tags=["credentials"])


@router.get("", response_model=list[CredentialOut])
def list_credentials(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("credentials_manage")),
):
    return [
        CredentialService.mask(credential)
        for credential in CredentialService.list_credentials(db)
    ]


@router.post("", response_model=CredentialOut)
def create_credential(
    payload: CredentialCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("credentials_manage")),
):
    try:
        credential = CredentialService.create(
            db,
            payload,
            created_by_user_id=current_user.id,
        )
    except IntegrityError:
        db.rollback()

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Credential key already exists",
        )

    return CredentialService.mask(credential)


@router.patch("/{credential_key}", response_model=CredentialOut)
def update_credential(
    credential_key: str,
    payload: CredentialUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("credentials_manage")),
):
    credential = CredentialService.get_by_key(db, credential_key)

    if not credential:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Credential not found",
        )

    return CredentialService.mask(
        CredentialService.update(
            db,
            credential,
            payload,
        )
    )


@router.delete("/{credential_key}")
def delete_credential(
    credential_key: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_flag("credentials_manage")),
):
    credential = CredentialService.get_by_key(db, credential_key)

    if not credential:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Credential not found",
        )

    CredentialService.delete(db, credential)

    return {
        "ok": True,
    }
