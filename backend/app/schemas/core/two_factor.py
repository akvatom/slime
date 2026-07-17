from pydantic import BaseModel


class TwoFactorStatusRead(BaseModel):
    enabled: bool


class TwoFactorSetupRead(BaseModel):
    secret: str
    otpauth_url: str


class TwoFactorConfirmRequest(BaseModel):
    code: str


class TwoFactorDisableRequest(BaseModel):
    code: str


class TwoFactorBackupCodesRead(BaseModel):
    codes: list[str]