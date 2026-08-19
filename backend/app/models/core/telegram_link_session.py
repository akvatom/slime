from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.sql import func

from app.core.db import Base


class TelegramLinkSession(Base):
    __tablename__ = "telegram_link_sessions"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False, index=True)

    phone_number = Column(String(32), nullable=False)
    code = Column(String(32), unique=True, nullable=False, index=True)

    status = Column(String(32), default="awaiting_contact", nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)

    telegram_user_id = Column(String(128), nullable=True, index=True)
    telegram_username = Column(String(120), nullable=True)
    telegram_first_name = Column(String(120), nullable=True)
    telegram_last_name = Column(String(120), nullable=True)
    contact_user_id = Column(String(128), nullable=True)
    contact_verified_at = Column(DateTime(timezone=True), nullable=True)
    metadata_json = Column(JSON, nullable=True, default=dict)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
