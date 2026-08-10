from typing import Literal

from pydantic import BaseModel, Field


class AccountSecurityRead(BaseModel):
    user_id: int
    username: str
    full_name: str | None = None
    role: str | None = None
    flags: list[str]


class AccountPasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=256)
    otp_code: str = Field(min_length=1, max_length=128)


class AccountPreferencesRead(BaseModel):
    language: Literal["ru", "en"]


class AccountPreferencesUpdate(BaseModel):
    language: Literal["ru", "en"]
