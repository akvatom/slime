import requests

from app.core.config import settings


class TelegramSender:
    @staticmethod
    def send_message(
        chat_id: str,
        text: str,
        buttons: list[dict] | None = None,
        inline_buttons: list[dict] | None = None,
        bot_token: str | None = None,
        remove_keyboard: bool = False,
    ) -> dict:
        token = bot_token or settings.TELEGRAM_CONSTRUCTOR_BOT_TOKEN

        if not token:
            return {
                "status": "skipped",
                "reason": "Telegram bot token is not set",
            }

        payload = {
            "chat_id": chat_id,
            "text": text,
        }

        if remove_keyboard:
            payload["reply_markup"] = {"remove_keyboard": True}

        elif inline_buttons:
            payload["reply_markup"] = {
                "inline_keyboard": [
                    [
                        {
                            "text": button["text"],
                            "callback_data": button.get("callback_data") or button["text"],
                        }
                        for button in inline_buttons
                    ]
                ]
            }

        elif buttons:
            payload["reply_markup"] = {
                "keyboard": [
                    [
                        {
                            "text": button["text"],
                            **({"request_contact": True} if button.get("request_contact") else {}),
                        }
                        for button in buttons
                    ]
                ],
                "resize_keyboard": True,
                "one_time_keyboard": True,
            }

        response = requests.post(
            f"https://api.telegram.org/bot{token}/sendMessage",
            json=payload,
            timeout=10,
        )

        return response.json()
