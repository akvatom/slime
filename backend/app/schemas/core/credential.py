from typing import Any

from pydantic import BaseModel, Field


class CredentialCreate(BaseModel):
    key: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=256)
    kind: str = Field(default="http", max_length=64)
    config: dict[str, Any] = Field(default_factory=dict)
    secret: dict[str, Any] = Field(default_factory=dict)


class CredentialUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=256)
    kind: str | None = Field(default=None, max_length=64)
    config: dict[str, Any] | None = None
    secret: dict[str, Any] | None = None


class CredentialOut(BaseModel):
    id: int
    key: str
    name: str
    kind: str
    config: dict[str, Any]
    secret_keys: list[str]

    model_config = {
        "from_attributes": True,
    }
