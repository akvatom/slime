from sqlalchemy import Boolean, Column, DateTime, Integer, String
from sqlalchemy.sql import func

from app.core.db import Base


class TelegramBotSettings(Base):
    __tablename__ = "telegram_bot_settings"

    id = Column(Integer, primary_key=True, index=True)

    enabled = Column(Boolean, default=False, nullable=False)
    bot_token = Column(String(255), nullable=True)
    bot_username = Column(String(120), nullable=True)

    webhook_url = Column(String(500), nullable=True)
    webhook_secret = Column(String(255), nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())