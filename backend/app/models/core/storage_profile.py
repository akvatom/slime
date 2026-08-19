from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint, text
from sqlalchemy.sql import func

from app.core.db import Base


class CoreStorageProfile(Base):
    __tablename__ = "core_storage_profiles"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    mode = Column(String(24), nullable=False, default="external")  # legacy discriminator; new profiles are generic S3-compatible
    endpoint_url = Column(String(1000), nullable=False)
    public_endpoint_url = Column(String(1000), nullable=True)
    region = Column(String(128), nullable=False, default="us-east-1")
    bucket = Column(String(255), nullable=False)
    access_key = Column(String(512), nullable=False)
    secret_key_ciphertext = Column(Text, nullable=False)
    use_ssl = Column(Boolean, nullable=False, default=True)
    path_style = Column(Boolean, nullable=False, default=True)
    is_default = Column(Boolean, nullable=False, default=False, index=True)
    is_active = Column(Boolean, nullable=False, default=True, index=True)
    max_upload_mb = Column(Integer, nullable=False, default=100)
    presign_ttl_seconds = Column(Integer, nullable=False, default=900)
    created_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    __table_args__ = (
        UniqueConstraint("name", name="uq_core_storage_profiles_name"),
        Index(
            "uq_core_storage_profiles_one_default",
            "is_default",
            unique=True,
            postgresql_where=text("is_default = true"),
        ),
    )
