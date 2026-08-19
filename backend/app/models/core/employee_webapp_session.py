from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String
from sqlalchemy.sql import func

from app.core.db import Base


class EmployeeWebAppSession(Base):
    __tablename__ = "employee_webapp_sessions"

    id = Column(Integer, primary_key=True, index=True)

    session_id = Column(String(128), unique=True, nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    telegram_user_id = Column(String(128), nullable=True, index=True)
    token_hash = Column(String(128), unique=True, nullable=True, index=True)

    status = Column(String(32), default="active", nullable=False, index=True)
    scope = Column(String(64), default="employee_webapp", nullable=False)
    auth_method = Column(String(64), default="qr", nullable=False)
    metadata_json = Column(JSON, nullable=False, default=dict)

    expires_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    last_seen_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
