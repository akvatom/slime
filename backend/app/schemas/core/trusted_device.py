from pydantic import BaseModel


class TrustedDeviceRead(BaseModel):
    id: int
    name: str | None = None
    user_agent: str | None = None
    ip_address: str | None = None
    is_active: bool
    created_at: str | None = None
    last_used_at: str | None = None
    expires_at: str | None = None
    is_current: bool = False