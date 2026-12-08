import hmac
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.audit import audit_event
from app.core.config import settings as core_settings
from app.core.request_body import read_json_object_limited
from app.core.db import get_db
from app.core.permissions import require_flag
from app.models.core.user import User
from app.schemas.core.telegram_bot import (
    TelegramBotSettingsRead,
    TelegramBotSettingsUpdate,
)
from app.services.core.telegram_bot_service import TelegramBotService
from app.services.core.telegram_link_service import TelegramLinkService
from app.services.core.telegram_sender import TelegramSender

router = APIRouter(prefix="/telegram/bot", tags=["telegram-bot"])


@router.get("/settings", response_model=TelegramBotSettingsRead)
def get_telegram_bot_settings(
    current_user: User = Depends(require_flag("telegram_bot_manage")),
    db: Session = Depends(get_db),
):
    return TelegramBotService(db).get_settings()


@router.put("/settings", response_model=TelegramBotSettingsRead)
def update_telegram_bot_settings(
    data: TelegramBotSettingsUpdate,
    current_user: User = Depends(require_flag("telegram_bot_manage")),
    db: Session = Depends(get_db),
):
    result = TelegramBotService(db).update_settings(data)

    audit_event(
        action="TELEGRAM_BOT_SETTINGS_UPDATED",
        entity_type="telegram_bot",
        metadata={
            "updated_by_user_id": current_user.id,
            "enabled": data.enabled,
        },
    )

    return result


@router.post("/test")
def test_telegram_bot(
    current_user: User = Depends(require_flag("telegram_bot_manage")),
    db: Session = Depends(get_db),
):
    result = TelegramBotService(db).test_bot()

    audit_event(
        action="TELEGRAM_BOT_TESTED",
        entity_type="telegram_bot",
        metadata={"ok": result.get("ok")},
    )

    return result




@router.post("/regenerate-webhook-credentials")
def regenerate_telegram_webhook_credentials(
    current_user: User = Depends(require_flag("telegram_bot_manage")),
    db: Session = Depends(get_db),
):
    result = TelegramBotService(db).regenerate_webhook_credentials()

    audit_event(
        action="TELEGRAM_WEBHOOK_CREDENTIALS_REGENERATED",
        entity_type="telegram_bot",
        metadata={"ok": result.get("ok"), "updated_by_user_id": current_user.id},
    )

    return result


@router.post("/set-webhook")
def set_telegram_webhook(
    current_user: User = Depends(require_flag("telegram_bot_manage")),
    db: Session = Depends(get_db),
):
    result = TelegramBotService(db).set_webhook()

    audit_event(
        action="TELEGRAM_WEBHOOK_SET",
        entity_type="telegram_bot",
        metadata={"ok": result.get("ok")},
    )

    return result


@router.post("/delete-webhook")
def delete_telegram_webhook(
    current_user: User = Depends(require_flag("telegram_bot_manage")),
    db: Session = Depends(get_db),
):
    result = TelegramBotService(db).delete_webhook()

    audit_event(
        action="TELEGRAM_WEBHOOK_DELETED",
        entity_type="telegram_bot",
        metadata={"ok": result.get("ok")},
    )

    return result


@router.post("/webhook/{path_token}")
async def telegram_webhook(
    path_token: str,
    request: Request,
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
    db: Session = Depends(get_db),
):
    service = TelegramBotService(db)
    settings = service.get_settings_row()
    webhook_secret = service.get_webhook_secret(settings)

    if not service.validate_path_token(settings, path_token):
        audit_event(
            action="TELEGRAM_WEBHOOK_REJECTED",
            entity_type="telegram_bot",
            metadata={"reason": "invalid_path_token"},
        )
        raise HTTPException(status_code=404, detail="Webhook not found")

    if webhook_secret and not hmac.compare_digest(str(webhook_secret), str(x_telegram_bot_api_secret_token or "")):
        audit_event(
            action="TELEGRAM_WEBHOOK_REJECTED",
            entity_type="telegram_bot",
            metadata={"reason": "invalid_secret"},
        )
        raise HTTPException(status_code=403, detail="Invalid webhook secret")

    update = await read_json_object_limited(request, max_bytes=core_settings.TELEGRAM_WEBHOOK_MAX_BODY_BYTES)
    link_result = TelegramLinkService(db).handle_system_bot_update(update)

    chat_id = (update.get("message") or {}).get("chat", {}).get("id")
    bot_token = service.get_bot_token(settings)

    if chat_id and bot_token:
        status = link_result.get("status")
        message = link_result.get("message")

        if status == "linked":
            TelegramSender.send_message(
                chat_id=str(chat_id),
                text="Telegram аккаунт привязан. Теперь можно входить через Employee WebApp и подтверждать QR login.",
                bot_token=bot_token,
                remove_keyboard=True,
            )
        elif status in {"ask_contact", "ask_start"}:
            TelegramSender.send_message(
                chat_id=str(chat_id),
                text=message or "Нажми кнопку ниже и поделись своим контактом.",
                bot_token=bot_token,
                buttons=[{"text": "Поделиться контактом", "request_contact": True}],
            )
        elif status == "ask_code":
            TelegramSender.send_message(
                chat_id=str(chat_id),
                text=message or "Контакт подтверждён. Отправь код со страницы аккаунта Slime.",
                bot_token=bot_token,
                remove_keyboard=True,
            )
        elif status in {"contact_rejected", "code_rejected"}:
            TelegramSender.send_message(
                chat_id=str(chat_id),
                text=message or "Не удалось подтвердить привязку. Проверь страницу аккаунта Slime и попробуй заново.",
                bot_token=bot_token,
            )
        elif status == "ignored":
            TelegramSender.send_message(
                chat_id=str(chat_id),
                text="Открой страницу аккаунта Slime, начни привязку Telegram, затем отправь /start этому боту.",
                bot_token=bot_token,
            )

    audit_event(
        action="TELEGRAM_WEBHOOK_RECEIVED",
        entity_type="telegram_bot",
        metadata={
            "update_id": update.get("update_id"),
            "has_message": "message" in update,
            "has_callback_query": "callback_query" in update,
            "link_status": link_result.get("status"),
            "link_reason": link_result.get("reason"),
        },
    )

    return {"ok": True, "link": link_result}
