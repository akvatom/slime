from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.sql import func

from app.core.db import Base


class UserSecuritySettings(Base):
    __tablename__ = "user_security_settings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), unique=True, nullable=False, index=True)

    otp_enabled = Column(Boolean, default=False, nullable=False)
    otp_secret = Column(String(255), nullable=True)
    otp_confirmed_at = Column(DateTime(timezone=True), nullable=True)
    backup_codes_hash = Column(String, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())