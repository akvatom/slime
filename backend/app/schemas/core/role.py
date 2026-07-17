from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class RoleFlagRead(BaseModel):
    id: int
    code: str
    description: str | None = None
    source: str
    module: str | None = None
    module_title: str | None = None
    group: str | None = None
    title: str | None = None
    declared_by: str | None = None

    model_config = ConfigDict(from_attributes=True)


class RoleBase(BaseModel):
    name: str
    description: str | None = None


class RoleCreate(RoleBase):
    flag_ids: list[int] = Field(default_factory=list)


class RoleUpdate(RoleBase):
    flag_ids: list[int] = Field(default_factory=list)


class RoleRead(RoleBase):
    id: int
    parent_id: int | None = None
    parent_name: str | None = None
    depth: int = 0
    can_manage: bool = False
    is_actor_role: bool = False
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RoleReadWithFlags(RoleRead):
    flags: list[RoleFlagRead] = Field(default_factory=list)


class RoleHierarchyItem(BaseModel):
    role_id: int
    parent_id: int


class RoleHierarchyUpdate(BaseModel):
    items: list[RoleHierarchyItem] = Field(default_factory=list)
