from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_current_user
from app.models.core.user import User
from app.services.core.notification_service import NotificationService

router = APIRouter(prefix="/notifications", tags=["notifications"])


@router.get("/count")
def get_notifications_count(
    current_user: User = Depends(get_current_user),
):
    return NotificationService.count_unread(current_user.id)


@router.get("")
def list_notifications(
    limit: int = 20,
    current_user: User = Depends(get_current_user),
):
    return NotificationService.list_notifications(current_user.id, limit=limit)


@router.post("/{notification_id}/read")
def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
):
    ok = NotificationService.mark_read(current_user.id, notification_id)

    if not ok:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found",
        )

    return {"detail": "Notification marked as read"}


@router.post("/read-all")
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
):
    count = NotificationService.mark_all_read(current_user.id)

    return {
        "detail": "Notifications marked as read",
        "count": count,
    }