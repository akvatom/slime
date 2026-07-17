from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, Integer, String

from app.core.db import Base


class RateLimitWhitelist(Base):
    __tablename__ = "rate_limit_whitelist"

    id = Column(Integer, primary_key=True, index=True)

    type = Column(String, nullable=False)  # ip | role
    value = Column(String, nullable=False)

    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)