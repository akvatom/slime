from datetime import datetime

from pydantic import BaseModel, ConfigDict


class FlagRead(BaseModel):
    id: int
    code: str
    description: str | None = None
    source: str
    module: str | None = None
    module_title: str | None = None
    group: str | None = None
    title: str | None = None
    declared_by: str | None = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)
