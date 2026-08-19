from pydantic import BaseModel

class LoginRequest(BaseModel):
    username: str
    password: str
    otp_code: str | None = None
    remember_device: bool = False


class TokenPair(BaseModel):
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str = "bearer"
    requires_2fa: bool = False
    detail: str | None = None

class RefreshRequest(BaseModel):
    refresh_token: str


class ActiveSessionRead(BaseModel):
    session_id: str
    token_hash: str
    user_id: int
    username: str
    full_name: str | None = None
    role: str | None = None
    role_id: int | None = None
    role_parent_id: int | None = None
    can_manage: bool = False
    ip_address: str | None = None
    user_agent: str | None = None
    browser: str | None = None
    device: str | None = None
    auth_method: str | None = "password"
    login_source: str | None = "site"
    metadata: dict | None = None
    created_at: str
    last_activity: str | None = None
    expires_at: str

class QrLoginStartRead(BaseModel):
    code: str
    qr_payload: str
    expires_at: str
    ttl_seconds: int = 30


class QrLoginStatusRead(BaseModel):
    status: str
    expires_at: str | None = None
    access_token: str | None = None
    refresh_token: str | None = None
    token_type: str = "bearer"
    user_id: int | None = None
