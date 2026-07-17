from sqlalchemy.orm import Session

from app.models.core.flag import Flag
from app.modules.flag_registry import overlay_flag_metadata


class FlagService:
    def __init__(self, db: Session):
        self.db = db

    def get_all(self) -> list[dict]:
        flags = self.db.query(Flag).order_by(Flag.source.asc(), Flag.code.asc()).all()
        result = [overlay_flag_metadata(flag) for flag in flags]
        return sorted(
            result,
            key=lambda item: (
                item.get("module") or item.get("source") or "other",
                item.get("code") or "",
            ),
        )

    def get_by_id(self, flag_id: int) -> Flag | None:
        return self.db.query(Flag).filter(Flag.id == flag_id).first()

    def get_by_code(self, code: str) -> Flag | None:
        return self.db.query(Flag).filter(Flag.code == code).first()
