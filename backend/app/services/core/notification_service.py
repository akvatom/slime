from __future__ import annotations
import json
import uuid
from datetime import UTC, datetime
from typing import Any

from app.core.config import settings
from app.core.valkey import valkey_client
from app.core.valkey_keys import valkey_key


def _notifications_key(user_id: int) -> str:
    return valkey_key("notifications", user_id)


def _notification_read_key(user_id: int) -> str:
    return valkey_key("notifications", "read", user_id)


class NotificationService:
    @staticmethod
    def create(
        user_id: int,
        module: str,
        notification_type: str,
        title: str,
        body: str | None = None,
        level: str = "info",
        link: str | None = None,
        metadata: dict[str, Any] | None = None,
    ) -> dict:
        notification = {
            "id": str(uuid.uuid4()),
            "module": module,
            "type": notification_type,
            "title": title,
            "body": body,
            "level": level,
            "link": link,
            "created_at": datetime.now(UTC).isoformat(),
            "read": False,
            "metadata": metadata or {},
        }

        key = _notifications_key(user_id)

        valkey_client.lpush(
            key,
            json.dumps(notification, ensure_ascii=False, default=str),
        )

        valkey_client.ltrim(key, 0, settings.NOTIFICATIONS_MAX_PER_USER - 1)
        valkey_client.expire(key, settings.NOTIFICATIONS_TTL_SECONDS)

        return notification

    @staticmethod
    def list_notifications(user_id: int, limit: int = 20) -> list[dict]:
        key = _notifications_key(user_id)
        rows = valkey_client.lrange(key, 0, max(limit - 1, 0))

        result = []

        for row in rows:
            if isinstance(row, bytes):
                row = row.decode("utf-8")

            try:
                result.append(json.loads(row))
            except Exception:
                continue

        return result

    @staticmethod
    def count_unread(user_id: int) -> dict:
        notifications = NotificationService.list_notifications(
            user_id,
            settings.NOTIFICATIONS_MAX_PER_USER,
        )

        unread = sum(1 for item in notifications if not item.get("read"))

        return {
            "unread": unread,
            "total": len(notifications),
        }

    @staticmethod
    def mark_read(user_id: int, notification_id: str) -> bool:
        notifications = NotificationService.list_notifications(
            user_id,
            settings.NOTIFICATIONS_MAX_PER_USER,
        )

        changed = False

        for item in notifications:
            if item.get("id") == notification_id:
                item["read"] = True
                changed = True
                break

        if not changed:
            return False

        NotificationService._replace_all(user_id, notifications)
        return True

    @staticmethod
    def mark_all_read(user_id: int) -> int:
        notifications = NotificationService.list_notifications(
            user_id,
            settings.NOTIFICATIONS_MAX_PER_USER,
        )

        count = 0

        for item in notifications:
            if not item.get("read"):
                item["read"] = True
                count += 1

        NotificationService._replace_all(user_id, notifications)

        return count

    @staticmethod
    def _replace_all(user_id: int, notifications: list[dict]) -> None:
        key = _notifications_key(user_id)

        valkey_client.delete(key)

        for item in reversed(notifications):
            valkey_client.lpush(
                key,
                json.dumps(item, ensure_ascii=False, default=str),
            )

        valkey_client.ltrim(key, 0, settings.NOTIFICATIONS_MAX_PER_USER - 1)
        valkey_client.expire(key, settings.NOTIFICATIONS_TTL_SECONDS)