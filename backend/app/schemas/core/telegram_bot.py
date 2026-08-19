from pydantic import BaseModel


class TelegramBotSettingsRead(BaseModel):
    enabled: bool
    bot_username: str | None = None
    bot_token_masked: str | None = None
    webhook_url: str | None = None
    webhook_secret_masked: str | None = None


class TelegramBotSettingsUpdate(BaseModel):
    enabled: bool = False
    bot_token: str | None = None
