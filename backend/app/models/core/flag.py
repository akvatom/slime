from sqlalchemy import Column, Integer, String, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime

from app.core.db import Base


class Flag(Base):
    __tablename__ = "flags"

    id = Column(Integer, primary_key=True, index=True)

    code = Column(String, unique=True, nullable=False)
    description = Column(String, nullable=True)
    source = Column(String, nullable=False, default="core")

    created_at = Column(DateTime, default=datetime.utcnow)

    role_flags = relationship(
        "RoleFlag",
        back_populates="flag",
        cascade="all, delete-orphan",
    )