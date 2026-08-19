from pydantic import BaseModel


class TelegramLinkStartRequest(BaseModel):
    phone_number: str


class TelegramLinkStatusRead(BaseModel):
    telegram_linked: bool
    telegram_username: str | None = None
    telegram_phone: str | None = None
    telegram_user_id: str | None = None
    pending: bool = False
    code: str | None = None
    link_step: str | None = None
    contact_verified: bool = False
    expires_at: str | None = None
