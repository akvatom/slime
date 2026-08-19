from __future__ import annotations

from pydantic import BaseModel, Field, field_validator


class StorageProfileBase(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    endpoint_url: str = Field(min_length=1, max_length=1000)
    public_endpoint_url: str | None = Field(default=None, max_length=1000)
    region: str = Field(default="us-east-1", min_length=1, max_length=128)
    bucket: str = Field(min_length=1, max_length=255)
    access_key: str = Field(min_length=1, max_length=512)
    use_ssl: bool = True
    path_style: bool = True
    is_default: bool = False
    is_active: bool = True
    max_upload_mb: int = Field(default=100, ge=1, le=512)
    presign_ttl_seconds: int = Field(default=900, ge=60, le=86400)

    @field_validator("endpoint_url", "public_endpoint_url")
    @classmethod
    def normalize_url(cls, value):
        if value in (None, ""):
            return None
        return str(value).strip().rstrip("/")


class StorageProfileCreate(StorageProfileBase):
    secret_key: str = Field(min_length=1, max_length=2048)


class StorageProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    endpoint_url: str | None = Field(default=None, min_length=1, max_length=1000)
    public_endpoint_url: str | None = Field(default=None, max_length=1000)
    region: str | None = Field(default=None, min_length=1, max_length=128)
    bucket: str | None = Field(default=None, min_length=1, max_length=255)
    access_key: str | None = Field(default=None, min_length=1, max_length=512)
    secret_key: str | None = Field(default=None, min_length=1, max_length=2048)
    use_ssl: bool | None = None
    path_style: bool | None = None
    is_default: bool | None = None
    is_active: bool | None = None
    max_upload_mb: int | None = Field(default=None, ge=1, le=512)
    presign_ttl_seconds: int | None = Field(default=None, ge=60, le=86400)
