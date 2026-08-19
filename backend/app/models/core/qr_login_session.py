from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.sql import func

from app.core.db import Base


class QrLoginSession(Base):
    __tablename__ = "qr_login_sessions"

    id = Column(Integer, primary_key=True, index=True)

    code = Column(String(64), unique=True, nullable=False, index=True)
    status = Column(String(32), default="pending", nullable=False, index=True)

    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    approved_by_telegram_user_id = Column(String(128), nullable=True, index=True)

    ip_address = Column(String(64), nullable=True)
    user_agent = Column(String(500), nullable=True)
    approved_ip_address = Column(String(64), nullable=True)
    approved_user_agent = Column(String(500), nullable=True)
    approval_metadata_json = Column(JSON, nullable=True, default=dict)

    expires_at = Column(DateTime(timezone=True), nullable=False, index=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
