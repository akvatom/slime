from sqlalchemy import Column, DateTime, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func

from app.core.db import Base


class Credential(Base):
    __tablename__ = "credentials"

    id = Column(Integer, primary_key=True, index=True)

    key = Column(String(128), nullable=False, index=True)
    name = Column(String(256), nullable=False)
    kind = Column(String(64), nullable=False, index=True)

    config_json = Column(JSON, nullable=False, default=dict)
    secret_json = Column(JSON, nullable=False, default=dict)

    created_by_user_id = Column(Integer, nullable=True, index=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
    )

    __table_args__ = (
        UniqueConstraint("key", name="uq_credentials_key"),
    )
