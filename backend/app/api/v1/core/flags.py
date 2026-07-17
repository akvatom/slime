from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.permissions import require_flag
from app.schemas.core.flag import FlagRead
from app.services.core.flag_service import FlagService

router = APIRouter()


@router.get("/", response_model=list[FlagRead])
def list_flags(
    db: Session = Depends(get_db),
    current_user=Depends(require_flag("flags_view")),
):
    service = FlagService(db)
    return service.get_all()