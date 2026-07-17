from typing import Any

from app.services.core.notification_service import NotificationService


def emit_user_notification(
    user_id: int,
    module: str,
    notification_type: str,
    title: str,
    body: str | None = None,
    level: str = "info",
    link: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> dict:
    return NotificationService.create(
        user_id=user_id,
        module=module,
        notification_type=notification_type,
        title=title,
        body=body,
        level=level,
        link=link,
        metadata=metadata,
    )