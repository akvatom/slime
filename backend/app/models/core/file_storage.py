from sqlalchemy import Column, DateTime, ForeignKey, Integer, JSON, String, UniqueConstraint
from sqlalchemy.sql import func

from app.core.db import Base


class CoreFile(Base):
    """A file known by Slime core, independent from any transport provider.

    Helpdesk/CRM/uploads should create CoreFile rows. Transport layers may cache
    provider-specific file ids for these rows, but CoreFile rows are not shown in
    constructor node pickers by default.
    """

    __tablename__ = "core_files"

    id = Column(Integer, primary_key=True, index=True)
    sha256 = Column(String(64), nullable=False, index=True)
    file_name = Column(String(255), nullable=True)
    mime_type = Column(String(180), nullable=True)
    size_bytes = Column(Integer, nullable=True)

    storage_provider = Column(String(64), nullable=False, default="local")
    storage_profile_id = Column(Integer, ForeignKey("core_storage_profiles.id", ondelete="SET NULL"), nullable=True, index=True)
    storage_bucket = Column(String(255), nullable=True)
    storage_key = Column(String(1000), nullable=True)

    owner_type = Column(String(80), nullable=True, index=True)
    owner_id = Column(String(120), nullable=True, index=True)
    created_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True, index=True)
    metadata_json = Column(JSON, nullable=False, default=dict)

    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    __table_args__ = (
        UniqueConstraint("sha256", "storage_provider", "storage_key", name="uq_core_files_hash_storage"),
    )
