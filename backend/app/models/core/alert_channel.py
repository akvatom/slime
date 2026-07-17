from sqlalchemy import Boolean, Column, DateTime, Integer, String, Text
from sqlalchemy.sql import func

from app.core.db import Base


class AlertChannel(Base):
    __tablename__ = "alert_channels"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    type = Column(String(40), nullable=False)  # telegram / discord / slack

    enabled = Column(Boolean, default=True, nullable=False)
    config_json = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), server_default=func.now())