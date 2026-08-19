from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.db import get_db
from app.models.core.user import User
from app.schemas.core.telegram import TelegramLinkStartRequest, TelegramLinkStatusRead
from app.services.core.telegram_link_service import TelegramLinkService

router = APIRouter(prefix="/account/telegram", tags=["account-telegram"])


@router.get("/status", response_model=TelegramLinkStatusRead)
def get_telegram_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return TelegramLinkService(db).get_status(current_user)


@router.post("/link/start", response_model=TelegramLinkStatusRead)
def start_telegram_link(
    data: TelegramLinkStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        return TelegramLinkService(db).start_link(current_user, data.phone_number)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


@router.post("/link/cancel", response_model=TelegramLinkStatusRead)
def cancel_telegram_link(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return TelegramLinkService(db).cancel_link(current_user)


@router.post("/link/unlink", response_model=TelegramLinkStatusRead)
def unlink_telegram_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return TelegramLinkService(db).unlink(current_user)


@router.post("/device/unlink", response_model=TelegramLinkStatusRead)
def unlink_telegram_webapp_device(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return TelegramLinkService(db).unlink_webapp_device(current_user)
