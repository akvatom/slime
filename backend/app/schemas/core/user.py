from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class UserBase(BaseModel):
    full_name: str
    username: str
    is_active: bool = True
    role_id: int


class UserCreate(UserBase):
    password: str


class UserUpdate(BaseModel):
    full_name: str | None = None
    username: str | None = None
    password: str | None = None
    is_active: bool | None = None
    role_id: int | None = None


class UserRoleRead(BaseModel):
    id: int
    name: str
    description: str | None = None
    parent_id: int | None = None

    model_config = ConfigDict(from_attributes=True)


class UserRead(UserBase):
    id: int
    created_at: datetime
    role: UserRoleRead | None = None

    model_config = ConfigDict(from_attributes=True)


class CurrentUser(BaseModel):
    id: int
    full_name: str
    username: str
    is_active: bool
    role_id: int
    role: str | None = None
    role_parent_id: int | None = None
    flags: list[str] = Field(default_factory=list)
    language: str = "ru"
