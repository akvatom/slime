from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class EmployeeWebAppSectionOut(BaseModel):
    key: str
    title: str
    name: str | None = None
    description: str | None = None
    icon: str | None = None
    component_type: str
    source: str
    module: str | None = None
    readonly: bool = True
    required: bool = False
    default_order: int = 1000
    default_enabled: bool = False
    content_schema: dict[str, Any] = Field(default_factory=dict)
    preview_data: dict[str, Any] = Field(default_factory=dict)


class EmployeeWebAppCardOut(BaseModel):
    key: str
    title: str
    name: str | None = None
    description: str | None = None
    icon: str | None = None
    component_type: str
    source: str
    module: str | None = None
    readonly: bool = True
    required: bool = False
    default_order: int = 1000
    default_enabled: bool = False
    target_sections: list[str] = Field(default_factory=list)
    content_schema: dict[str, Any] = Field(default_factory=dict)
    preview_data: dict[str, Any] = Field(default_factory=dict)


class EmployeeWebAppCustomSectionCreate(BaseModel):
    key: str
    title: str
    description: str | None = None
    icon: str | None = None
    component_type: str = "custom.card"
    content_json: dict[str, Any] = Field(default_factory=dict)
    is_active: bool = True


class EmployeeWebAppCustomSectionUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    icon: str | None = None
    component_type: str | None = None
    content_json: dict[str, Any] | None = None
    is_active: bool | None = None


class EmployeeWebAppCustomSectionOut(BaseModel):
    id: int
    key: str
    title: str
    description: str | None
    icon: str | None
    component_type: str
    content_json: dict[str, Any]
    is_active: bool
    created_by_id: int | None
    created_at: datetime | None
    updated_at: datetime | None

    model_config = {
        "from_attributes": True,
    }


class EmployeeWebAppLayoutUpdate(BaseModel):
    layout_json: dict[str, Any]


class EmployeeWebAppRoleLayoutOut(BaseModel):
    id: int | None = None
    role_id: int
    role_name: str | None = None
    layout_json: dict[str, Any]
    resolved_sections: list[dict[str, Any]] = Field(default_factory=list)
    created_at: datetime | None = None
    updated_at: datetime | None = None


class EmployeeWebAppRegistryOut(BaseModel):
    sections: list[EmployeeWebAppSectionOut]
    cards: list[EmployeeWebAppCardOut] = Field(default_factory=list)
    custom_sections: list[EmployeeWebAppCustomSectionOut]
    core_section_keys: list[str]
    core_quick_section_keys: list[str] = Field(default_factory=list)
    core_editable_section_keys: list[str] = Field(default_factory=list)
    protected_card_keys: list[str] = Field(default_factory=list)
    security: dict[str, Any]


class EmployeeWebAppRuntimeBootstrapOut(BaseModel):
    role_id: int | None = None
    role_name: str | None = None
    sections: list[dict[str, Any]]
    theme: dict[str, Any]
    security: dict[str, Any]


class EmployeeWebAppTelegramAuthRequest(BaseModel):
    init_data: str
    device_token: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    geo: dict[str, Any] | None = None


class EmployeeWebAppAuthOut(BaseModel):
    token: str
    token_type: str = "employee_webapp"
    expires_at: datetime | None = None
    device_bound: bool = True
    device_session_id: str | None = None
    user: dict[str, Any]


class EmployeeWebAppLanguagePreference(BaseModel):
    language: str = Field(pattern="^(ru|en)$")


class EmployeeWebAppQrApproveRequest(BaseModel):
    code: str
    metadata: dict[str, Any] = Field(default_factory=dict)
    geo: dict[str, Any] | None = None
