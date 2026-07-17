from sqlalchemy import Column, Integer, ForeignKey
from sqlalchemy.orm import relationship

from app.core.db import Base


class RoleFlag(Base):
    __tablename__ = "role_flags"

    role_id = Column(Integer, ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True)
    flag_id = Column(Integer, ForeignKey("flags.id", ondelete="CASCADE"), primary_key=True)

    role = relationship("Role", back_populates="role_flags")
    flag = relationship("Flag", back_populates="role_flags")