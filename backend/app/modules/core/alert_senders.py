import json
import urllib.request


def send_telegram_alert(config: dict, text: str) -> None:
    bot_token = config.get("bot_token")
    chat_id = config.get("chat_id")

    if not bot_token or not chat_id:
        return

    url = f"https://api.telegram.org/bot{bot_token}/sendMessage"

    payload = json.dumps({
        "chat_id": chat_id,
        "text": text,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
    }).encode("utf-8")

    request = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=8) as response:
        response.read()


def send_webhook_alert(config: dict, text: str) -> None:
    webhook_url = config.get("webhook_url")

    if not webhook_url:
        return

    payload = json.dumps({
        "content": text,
        "text": text,
    }).encode("utf-8")

    request = urllib.request.Request(
        webhook_url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=8) as response:
        response.read()


def send_alert_to_channel(channel_type: str, config: dict, text: str) -> None:
    if channel_type == "telegram":
        send_telegram_alert(config, text)
        return

    if channel_type in {"discord", "slack"}:
        send_webhook_alert(config, text)
        return