from pydantic import BaseModel


class AlertRuleRead(BaseModel):
    id: int
    code: str
    title: str
    enabled: bool
    threshold: int
    window_seconds: int
    cooldown_seconds: int

    class Config:
        from_attributes = True


class AlertRuleUpdate(BaseModel):
    enabled: bool
    threshold: int
    window_seconds: int
    cooldown_seconds: int


class AlertChannelRead(BaseModel):
    id: int
    name: str
    type: str
    enabled: bool
    config: dict | None = None


class AlertChannelCreate(BaseModel):
    name: str
    type: str
    enabled: bool = True
    config: dict | None = None


class AlertChannelUpdate(BaseModel):
    name: str
    enabled: bool
    config: dict | None = None