from pydantic import BaseModel


class TwoFactorStatusRead(BaseModel):
    enabled: bool


class TwoFactorSetupRequest(BaseModel):
    current_password: str
    current_code: str | None = None


class TwoFactorSetupRead(BaseModel):
    secret: str
    otpauth_url: str


class TwoFactorConfirmRequest(BaseModel):
    code: str


class TwoFactorDisableRequest(BaseModel):
    current_password: str
    code: str


class TwoFactorBackupCodesRead(BaseModel):
    codes: list[str]
