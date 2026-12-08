"""Bring the public core-only schema up to the current Slime kernel.

Adds Employee WebApp, S3-compatible Core Storage and core Telegram account/
QR-login primitives without pulling optional product modules into the repo.

Revision ID: 0003_core_webapp_storage_telegram
Revises: 0002_add_user_language
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "0003_core_webapp_storage_telegram"
down_revision: Union[str, Sequence[str], None] = "0002_add_user_language"
branch_labels = None
depends_on = None

def upgrade() -> None:
    # This revision ID has 33 characters; the default Alembic version column is VARCHAR(32).
    # Widen before Alembic records this revision; keep all existing revision IDs.
    op.alter_column("alembic_version", "version_num", type_=sa.String(64), existing_type=sa.String(32), existing_nullable=False)
    op.create_table(
        "core_storage_profiles",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(255), nullable=False),
        sa.Column("mode", sa.String(24), nullable=False, server_default="external"),
        sa.Column("endpoint_url", sa.String(1000), nullable=False),
        sa.Column("public_endpoint_url", sa.String(1000), nullable=True),
        sa.Column("region", sa.String(128), nullable=False, server_default="us-east-1"),
        sa.Column("bucket", sa.String(255), nullable=False),
        sa.Column("access_key", sa.String(512), nullable=False),
        sa.Column("secret_key_ciphertext", sa.Text(), nullable=False),
        sa.Column("use_ssl", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("path_style", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("is_default", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("max_upload_mb", sa.Integer(), nullable=False, server_default="100"),
        sa.Column("presign_ttl_seconds", sa.Integer(), nullable=False, server_default="900"),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("name", name="uq_core_storage_profiles_name"),
    )
    op.create_index("ix_core_storage_profiles_id", "core_storage_profiles", ["id"])
    op.create_index("ix_core_storage_profiles_is_default", "core_storage_profiles", ["is_default"])
    op.create_index("ix_core_storage_profiles_is_active", "core_storage_profiles", ["is_active"])
    op.create_index("uq_core_storage_profiles_one_default", "core_storage_profiles", ["is_default"], unique=True, postgresql_where=sa.text("is_default = true"))

    op.add_column("core_files", sa.Column("storage_profile_id", sa.Integer(), nullable=True))
    op.add_column("core_files", sa.Column("storage_bucket", sa.String(255), nullable=True))
    op.create_foreign_key("fk_core_files_storage_profile_id_core_storage_profiles", "core_files", "core_storage_profiles", ["storage_profile_id"], ["id"], ondelete="SET NULL")
    op.create_index("ix_core_files_storage_profile_id", "core_files", ["storage_profile_id"])

    op.create_table(
        "employee_webapp_custom_sections",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("key", sa.String(128), nullable=False),
        sa.Column("title", sa.String(255), nullable=False), sa.Column("description", sa.Text(), nullable=True),
        sa.Column("icon", sa.String(64), nullable=True), sa.Column("component_type", sa.String(64), nullable=False, server_default="custom.card"),
        sa.Column("content_json", sa.JSON(), nullable=False), sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"]), sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("key"))
    op.create_index("ix_employee_webapp_custom_sections_id", "employee_webapp_custom_sections", ["id"])
    op.create_index("ix_employee_webapp_custom_sections_key", "employee_webapp_custom_sections", ["key"])
    op.create_index("ix_employee_webapp_custom_sections_created_by_id", "employee_webapp_custom_sections", ["created_by_id"])

    op.create_table(
        "employee_webapp_role_layouts",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("role_id", sa.Integer(), nullable=False),
        sa.Column("layout_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"]), sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("role_id"))
    op.create_index("ix_employee_webapp_role_layouts_id", "employee_webapp_role_layouts", ["id"])
    op.create_index("ix_employee_webapp_role_layouts_role_id", "employee_webapp_role_layouts", ["role_id"])

    op.create_table(
        "employee_webapp_sessions",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("session_id", sa.String(128), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True), sa.Column("telegram_user_id", sa.String(128), nullable=True),
        sa.Column("token_hash", sa.String(128), nullable=True), sa.Column("status", sa.String(32), nullable=False, server_default="active"),
        sa.Column("scope", sa.String(64), nullable=False, server_default="employee_webapp"),
        sa.Column("auth_method", sa.String(64), nullable=False, server_default="qr"), sa.Column("metadata_json", sa.JSON(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True), sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]), sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("session_id"), sa.UniqueConstraint("token_hash"))
    for col in ("id","session_id","user_id","telegram_user_id","token_hash","status"):
        op.create_index(f"ix_employee_webapp_sessions_{col}", "employee_webapp_sessions", [col])

    op.create_table(
        "telegram_accounts",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("telegram_user_id", sa.String(64), nullable=True), sa.Column("telegram_username", sa.String(120), nullable=True),
        sa.Column("phone_number", sa.String(32), nullable=True), sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]), sa.PrimaryKeyConstraint("id"), sa.UniqueConstraint("user_id"))
    op.create_index("ix_telegram_accounts_id", "telegram_accounts", ["id"])
    op.create_index("ix_telegram_accounts_telegram_user_id", "telegram_accounts", ["telegram_user_id"], unique=True)

    op.create_table(
        "telegram_link_sessions",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("phone_number", sa.String(32), nullable=False), sa.Column("code", sa.String(32), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="awaiting_contact"),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("telegram_user_id", sa.String(128), nullable=True), sa.Column("telegram_username", sa.String(120), nullable=True),
        sa.Column("telegram_first_name", sa.String(120), nullable=True), sa.Column("telegram_last_name", sa.String(120), nullable=True),
        sa.Column("contact_user_id", sa.String(128), nullable=True), sa.Column("contact_verified_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("metadata_json", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]), sa.PrimaryKeyConstraint("id"))
    op.create_index("ix_telegram_link_sessions_id", "telegram_link_sessions", ["id"])
    op.create_index("ix_telegram_link_sessions_user_id", "telegram_link_sessions", ["user_id"])
    op.create_index("ix_telegram_link_sessions_code", "telegram_link_sessions", ["code"], unique=True)
    op.create_index("ix_telegram_link_sessions_telegram_user_id", "telegram_link_sessions", ["telegram_user_id"])

    op.create_table(
        "telegram_bot_settings",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("bot_token", sa.String(255), nullable=True), sa.Column("bot_username", sa.String(120), nullable=True),
        sa.Column("webhook_url", sa.String(500), nullable=True), sa.Column("webhook_secret", sa.String(255), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True), sa.PrimaryKeyConstraint("id"))
    op.create_index("ix_telegram_bot_settings_id", "telegram_bot_settings", ["id"])

    op.create_table(
        "qr_login_sessions",
        sa.Column("id", sa.Integer(), nullable=False), sa.Column("code", sa.String(64), nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"), sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("approved_by_telegram_user_id", sa.String(128), nullable=True), sa.Column("ip_address", sa.String(64), nullable=True),
        sa.Column("user_agent", sa.String(500), nullable=True), sa.Column("approved_ip_address", sa.String(64), nullable=True),
        sa.Column("approved_user_agent", sa.String(500), nullable=True), sa.Column("approval_metadata_json", sa.JSON(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False), sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"]), sa.PrimaryKeyConstraint("id"))
    op.create_index("ix_qr_login_sessions_id", "qr_login_sessions", ["id"])
    op.create_index("ix_qr_login_sessions_code", "qr_login_sessions", ["code"], unique=True)
    op.create_index("ix_qr_login_sessions_status", "qr_login_sessions", ["status"])
    op.create_index("ix_qr_login_sessions_user_id", "qr_login_sessions", ["user_id"])
    op.create_index("ix_qr_login_sessions_approved_by_telegram_user_id", "qr_login_sessions", ["approved_by_telegram_user_id"])
    op.create_index("ix_qr_login_sessions_expires_at", "qr_login_sessions", ["expires_at"])

def downgrade() -> None:
    op.drop_table("qr_login_sessions")
    op.drop_table("telegram_bot_settings")
    op.drop_table("telegram_link_sessions")
    op.drop_table("telegram_accounts")
    op.drop_table("employee_webapp_sessions")
    op.drop_table("employee_webapp_role_layouts")
    op.drop_table("employee_webapp_custom_sections")
    op.drop_index("ix_core_files_storage_profile_id", table_name="core_files")
    op.drop_constraint("fk_core_files_storage_profile_id_core_storage_profiles", "core_files", type_="foreignkey")
    op.drop_column("core_files", "storage_bucket")
    op.drop_column("core_files", "storage_profile_id")
    op.drop_table("core_storage_profiles")
