from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import relationship

from app.core.db import Base


class Role(Base):
    __tablename__ = "roles"

    id = Column(Integer, primary_key=True, index=True)

    name = Column(String, unique=True, nullable=False)
    description = Column(String, nullable=True)
    parent_id = Column(
        Integer,
        ForeignKey("roles.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )

    created_at = Column(DateTime, default=datetime.utcnow)

    parent = relationship(
        "Role",
        remote_side=[id],
        back_populates="children",
        foreign_keys=[parent_id],
    )
    children = relationship(
        "Role",
        back_populates="parent",
        foreign_keys=[parent_id],
        order_by="Role.id",
    )
    users = relationship("User", back_populates="role")
    role_flags = relationship(
        "RoleFlag",
        back_populates="role",
        cascade="all, delete-orphan",
    )
