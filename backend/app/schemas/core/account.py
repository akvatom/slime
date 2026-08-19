from pydantic import BaseModel, Field


class AccountSecurityRead(BaseModel):
    user_id: int
    username: str
    full_name: str | None = None
    role: str | None = None
    flags: list[str]

    geo_required: bool
    telegram_linked: bool = False
    telegram_username: str | None = None
    telegram_phone: str | None = None
    telegram_user_id: str | None = None

    qr_login_available: bool = False
    telegram_webapp_device_bound: bool = False
    telegram_webapp_device_count: int = 0


class AccountPasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=256)
    otp_code: str = Field(min_length=1, max_length=128)


class AccountPreferencesUpdate(BaseModel):
    language: str = Field(pattern="^(ru|en)$")


class AccountPreferencesRead(BaseModel):
    language: str
