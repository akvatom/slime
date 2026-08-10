"""Add preferred interface language to users.

Revision ID: 0002_add_user_language
Revises: 0001_core_v1
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "0002_add_user_language"
down_revision: Union[str, Sequence[str], None] = "0001_core_v1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("language", sa.String(length=8), nullable=False, server_default="ru"),
    )


def downgrade() -> None:
    op.drop_column("users", "language")
