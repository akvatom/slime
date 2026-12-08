from __future__ import annotations

import hashlib
import re
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any

from fastapi import HTTPException, status
from valkey.exceptions import ValkeyError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.employee_webapp_registry import (
    CORE_EMPLOYEE_WEBAPP_EDITABLE_SECTION_KEYS,
    CORE_EMPLOYEE_WEBAPP_QR_CARD_KEY,
    CORE_EMPLOYEE_WEBAPP_QUICK_SECTION_KEYS,
    CORE_EMPLOYEE_WEBAPP_SECTION_KEYS,
    employee_webapp_registry,
)
from app.core.security import hash_token
from app.core.valkey import valkey_client
from app.core.valkey_keys import valkey_key
from app.core.geo_policy import require_geo_if_role_requires_it
from app.core.audit import audit_event
from app.models.core.employee_webapp_custom_section import EmployeeWebAppCustomSection
from app.models.core.employee_webapp_role_layout import EmployeeWebAppRoleLayout
from app.models.core.employee_webapp_session import EmployeeWebAppSession
from app.models.core.telegram_account import TelegramAccount
from app.models.core.role import Role
from app.models.core.user import User
from app.services.core.telegram_bot_service import TelegramBotService
from app.schemas.core.employee_webapp import (
    EmployeeWebAppCustomSectionCreate,
    EmployeeWebAppCustomSectionUpdate,
    EmployeeWebAppLayoutUpdate,
)

SECTION_KEY_RE = re.compile(r"^[a-z0-9][a-z0-9_.-]{2,126}$")


class EmployeeWebAppService:
    @staticmethod
    def list_custom_sections(db: Session, include_inactive: bool = True):
        query = db.query(EmployeeWebAppCustomSection)

        if not include_inactive:
            query = query.filter(EmployeeWebAppCustomSection.is_active.is_(True))

        return query.order_by(EmployeeWebAppCustomSection.id.desc()).all()

    @staticmethod
    def create_custom_section(
        db: Session,
        payload: EmployeeWebAppCustomSectionCreate,
        current_user: User,
    ) -> EmployeeWebAppCustomSection:
        key = payload.key.strip().lower()

        EmployeeWebAppService.validate_custom_key(key)

        if employee_webapp_registry.get_section(key):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Section key is reserved by core or module registry",
            )

        exists = (
            db.query(EmployeeWebAppCustomSection)
            .filter(EmployeeWebAppCustomSection.key == key)
            .first()
        )

        if exists:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Custom section key already exists",
            )

        item = EmployeeWebAppCustomSection(
            key=key,
            title=payload.title,
            description=payload.description,
            icon=payload.icon,
            component_type=payload.component_type,
            content_json=payload.content_json or {},
            is_active=payload.is_active,
            created_by_id=current_user.id,
        )

        db.add(item)
        db.commit()
        db.refresh(item)

        return item

    @staticmethod
    def update_custom_section(
        db: Session,
        section_id: int,
        payload: EmployeeWebAppCustomSectionUpdate,
    ) -> EmployeeWebAppCustomSection:
        item = (
            db.query(EmployeeWebAppCustomSection)
            .filter(EmployeeWebAppCustomSection.id == section_id)
            .first()
        )

        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Custom section not found",
            )

        if payload.title is not None:
            item.title = payload.title
        if payload.description is not None:
            item.description = payload.description
        if payload.icon is not None:
            item.icon = payload.icon
        if payload.component_type is not None:
            item.component_type = payload.component_type
        if payload.content_json is not None:
            item.content_json = payload.content_json
        if payload.is_active is not None:
            item.is_active = payload.is_active

        db.commit()
        db.refresh(item)

        return item

    @staticmethod
    def delete_custom_section(db: Session, section_id: int) -> None:
        item = (
            db.query(EmployeeWebAppCustomSection)
            .filter(EmployeeWebAppCustomSection.id == section_id)
            .first()
        )

        if not item:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Custom section not found",
            )

        db.delete(item)
        db.commit()

    @staticmethod
    def get_role_layout(db: Session, role_id: int) -> EmployeeWebAppRoleLayout | None:
        return (
            db.query(EmployeeWebAppRoleLayout)
            .filter(EmployeeWebAppRoleLayout.role_id == role_id)
            .first()
        )

    @staticmethod
    def save_role_layout(
        db: Session,
        role_id: int,
        payload: EmployeeWebAppLayoutUpdate,
    ) -> EmployeeWebAppRoleLayout:
        role = EmployeeWebAppService.require_role(db, role_id)
        layout_json = EmployeeWebAppService.normalize_layout(payload.layout_json)

        item = EmployeeWebAppService.get_role_layout(db, role.id)

        if not item:
            item = EmployeeWebAppRoleLayout(
                role_id=role.id,
                layout_json=layout_json,
            )
            db.add(item)
        else:
            item.layout_json = layout_json

        db.commit()
        db.refresh(item)

        return item

    @staticmethod
    def list_role_layouts(db: Session) -> list[dict[str, Any]]:
        roles = db.query(Role).order_by(Role.name.asc()).all()
        layouts = {
            item.role_id: item
            for item in db.query(EmployeeWebAppRoleLayout).all()
        }

        return [
            EmployeeWebAppService.serialize_role_layout(
                db=db,
                role=role,
                layout=layouts.get(role.id),
            )
            for role in roles
        ]

    @staticmethod
    def serialize_role_layout(
        db: Session,
        role: Role,
        layout: EmployeeWebAppRoleLayout | None,
    ) -> dict[str, Any]:
        layout_json = EmployeeWebAppService.normalize_layout(
            layout.layout_json if layout else EmployeeWebAppService.default_layout_json()
        )

        return {
            "id": layout.id if layout else None,
            "role_id": role.id,
            "role_name": role.name,
            "layout_json": layout_json,
            "resolved_sections": EmployeeWebAppService.resolve_sections(db, layout_json),
            "created_at": layout.created_at if layout else None,
            "updated_at": layout.updated_at if layout else None,
        }

    @staticmethod
    def runtime_bootstrap(
        db: Session,
        role_id: int | None = None,
    ) -> dict[str, Any]:
        role = None
        layout = None

        if role_id:
            role = EmployeeWebAppService.require_role(db, role_id)
            layout = EmployeeWebAppService.get_role_layout(db, role.id)

        layout_json = EmployeeWebAppService.normalize_layout(
            layout.layout_json if layout else EmployeeWebAppService.default_layout_json()
        )

        return {
            "role_id": role.id if role else None,
            "role_name": role.name if role else None,
            "sections": EmployeeWebAppService.resolve_sections(db, layout_json),
            "theme": layout_json.get("theme") or EmployeeWebAppService.default_theme_config(),
            "security": EmployeeWebAppService.security_descriptor(),
        }

    @staticmethod
    def registry_payload(db: Session) -> dict[str, Any]:
        return {
            "sections": employee_webapp_registry.list_sections(),
            "cards": employee_webapp_registry.list_cards(),
            "custom_sections": EmployeeWebAppService.list_custom_sections(db),
            "core_section_keys": CORE_EMPLOYEE_WEBAPP_SECTION_KEYS,
            "core_quick_section_keys": CORE_EMPLOYEE_WEBAPP_QUICK_SECTION_KEYS,
            "core_editable_section_keys": CORE_EMPLOYEE_WEBAPP_EDITABLE_SECTION_KEYS,
            "protected_card_keys": [CORE_EMPLOYEE_WEBAPP_QR_CARD_KEY],
            "security": EmployeeWebAppService.security_descriptor(),
        }

    @staticmethod
    def default_layout_json() -> dict[str, Any]:
        return {
            "version": 1,
            "theme": EmployeeWebAppService.default_theme_config(),
            "sections": [
                {
                    "key": key,
                    "enabled": True,
                    "cards": EmployeeWebAppService.default_cards_for_section(key),
                }
                for key in CORE_EMPLOYEE_WEBAPP_SECTION_KEYS
            ],
        }

    @staticmethod
    def normalize_layout(layout_json: dict[str, Any] | None) -> dict[str, Any]:
        layout_json = layout_json or {}
        sections = layout_json.get("sections") or []
        result = []
        seen = set()

        for index, item in enumerate(sections):
            if not isinstance(item, dict):
                continue

            key = str(item.get("key") or "").strip().lower()

            if not key or key in seen:
                continue

            seen.add(key)
            result.append({
                "key": key,
                "enabled": bool(item.get("enabled", True)),
                "order": EmployeeWebAppService.safe_int(item.get("order"), index),
                "cards": EmployeeWebAppService.normalize_cards_for_section(
                    key,
                    item.get("cards"),
                ),
            })

        for default_index, key in enumerate(CORE_EMPLOYEE_WEBAPP_SECTION_KEYS):
            if key in seen:
                continue

            result.insert(default_index, {
                "key": key,
                "enabled": True,
                "order": default_index,
                "cards": EmployeeWebAppService.default_cards_for_section(key),
            })
            seen.add(key)

        for item in result:
            if item["key"] in CORE_EMPLOYEE_WEBAPP_SECTION_KEYS:
                item["enabled"] = True
                item["required"] = True

            item["cards"] = EmployeeWebAppService.normalize_cards_for_section(
                item["key"],
                item.get("cards"),
            )

        result = sorted(
            result,
            key=lambda item: (
                item.get("order", 1000),
                item["key"] not in CORE_EMPLOYEE_WEBAPP_SECTION_KEYS,
                item["key"],
            ),
        )

        for index, item in enumerate(result):
            item["order"] = index

        return {
            "version": int(layout_json.get("version") or 1),
            "theme": EmployeeWebAppService.normalize_theme_config(layout_json.get("theme")),
            "sections": result,
        }

    @staticmethod
    def default_theme_config() -> dict[str, Any]:
        return {
            "mode": "telegram_auto",
            "accent_source": "telegram_first",
            "site_mapping": "slime_tokens",
            "allow_user_override": True,
            "settings_storage": "browser_local_storage",
            "accent_strategy": "telegram_theme_params_to_slime_accent",
        }

    @staticmethod
    def normalize_theme_config(theme: Any) -> dict[str, Any]:
        source = theme if isinstance(theme, dict) else {}
        default = EmployeeWebAppService.default_theme_config()

        allowed_modes = {"telegram_auto", "site_auto", "dark", "light"}
        allowed_accents = {"telegram_first", "site_first", "telegram_only", "site_only"}
        allowed_mappings = {"slime_tokens", "raw_telegram", "soft_mobile"}

        mode = source.get("mode") if source.get("mode") in allowed_modes else default["mode"]
        accent_source = source.get("accent_source") if source.get("accent_source") in allowed_accents else default["accent_source"]
        site_mapping = source.get("site_mapping") if source.get("site_mapping") in allowed_mappings else default["site_mapping"]

        return {
            **default,
            "mode": mode,
            "accent_source": accent_source,
            "site_mapping": site_mapping,
            "allow_user_override": source.get("allow_user_override") is not False,
        }

    @staticmethod
    def normalize_cards_for_section(
        section_key: str,
        cards: list[dict[str, Any]] | None,
    ) -> list[dict[str, Any]]:
        source_cards = cards if isinstance(cards, list) else EmployeeWebAppService.default_cards_for_section(section_key)
        result = []
        seen = set()

        for index, item in enumerate(source_cards):
            if not isinstance(item, dict):
                continue

            key = str(item.get("key") or "").strip().lower()
            if not key or key in seen:
                continue

            seen.add(key)
            is_protected_qr = section_key == "core.home" and key == CORE_EMPLOYEE_WEBAPP_QR_CARD_KEY
            registry_card = employee_webapp_registry.get_card(key) or {}

            result.append({
                "key": key,
                "enabled": True if is_protected_qr else bool(item.get("enabled", True)),
                "order": EmployeeWebAppService.safe_int(item.get("order"), registry_card.get("default_order", index)),
                "required": bool(item.get("required") or registry_card.get("required") or is_protected_qr),
                "content_json": item.get("content_json") if isinstance(item.get("content_json"), dict) else {},
            })

        if section_key == "core.home" and CORE_EMPLOYEE_WEBAPP_QR_CARD_KEY not in seen:
            result.insert(0, {
                "key": CORE_EMPLOYEE_WEBAPP_QR_CARD_KEY,
                "enabled": True,
                "order": 0,
                "required": True,
                "content_json": {},
            })

        result = sorted(result, key=lambda item: (item.get("order", 1000), item["key"]))

        for index, item in enumerate(result):
            item["order"] = index

        return result

    @staticmethod
    def default_cards_for_section(section_key: str) -> list[dict[str, Any]]:
        return employee_webapp_registry.default_cards_for_section(section_key)

    @staticmethod
    def safe_int(value: Any, fallback: int) -> int:
        try:
            return int(value)
        except (TypeError, ValueError):
            return fallback

    @staticmethod
    def resolve_sections(
        db: Session,
        layout_json: dict[str, Any],
    ) -> list[dict[str, Any]]:
        layout_json = EmployeeWebAppService.normalize_layout(layout_json)
        custom_by_key = {
            item.key: item
            for item in EmployeeWebAppService.list_custom_sections(db, include_inactive=False)
        }

        resolved = []

        for item in layout_json.get("sections", []):
            key = item["key"]
            registry_item = employee_webapp_registry.get_section(key)
            custom_item = custom_by_key.get(key)

            if registry_item:
                section = {
                    **registry_item,
                    "enabled": bool(item.get("enabled", True)),
                    "order": item.get("order", 0),
                    "content_json": registry_item.get("preview_data") or {},
                    "cards": EmployeeWebAppService.resolve_cards(item.get("cards", [])),
                }
            elif custom_item:
                section = {
                    "key": custom_item.key,
                    "title": custom_item.title,
                    "name": custom_item.title,
                    "description": custom_item.description,
                    "icon": custom_item.icon or "square",
                    "component_type": custom_item.component_type,
                    "source": "custom",
                    "module": None,
                    "readonly": False,
                    "required": False,
                    "default_order": 1000,
                    "default_enabled": False,
                    "content_schema": {},
                    "preview_data": custom_item.content_json or {},
                    "content_json": custom_item.content_json or {},
                    "enabled": bool(item.get("enabled", True)),
                    "order": item.get("order", 0),
                    "cards": EmployeeWebAppService.resolve_cards(item.get("cards", [])),
                }
            else:
                continue

            if section["key"] in CORE_EMPLOYEE_WEBAPP_SECTION_KEYS:
                section["enabled"] = True
                section["required"] = True

            if section.get("enabled"):
                resolved.append(section)

        return sorted(resolved, key=lambda section: section.get("order", 1000))

    @staticmethod
    def resolve_cards(cards: list[dict[str, Any]]) -> list[dict[str, Any]]:
        resolved = []

        for item in cards or []:
            key = item.get("key")
            registry_card = employee_webapp_registry.get_card(key)

            if registry_card:
                card = {
                    **registry_card,
                    "enabled": bool(item.get("enabled", True)),
                    "order": item.get("order", 0),
                    "required": bool(item.get("required") or registry_card.get("required")),
                    "content_json": {
                        **(registry_card.get("preview_data") or {}),
                        **(item.get("content_json") or {}),
                    },
                }
            else:
                card = {
                    "key": key,
                    "title": key,
                    "name": key,
                    "description": None,
                    "icon": "square",
                    "component_type": "custom.card",
                    "source": "layout",
                    "module": None,
                    "readonly": False,
                    "required": bool(item.get("required", False)),
                    "default_order": 1000,
                    "default_enabled": False,
                    "target_sections": [],
                    "content_schema": {},
                    "preview_data": {},
                    "enabled": bool(item.get("enabled", True)),
                    "order": item.get("order", 0),
                    "content_json": item.get("content_json") or {},
                }

            if card.get("enabled"):
                resolved.append(card)

        return sorted(resolved, key=lambda card: card.get("order", 1000))

    @staticmethod
    def require_role(db: Session, role_id: int) -> Role:
        role = db.query(Role).filter(Role.id == role_id).first()

        if not role:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Role not found",
            )

        return role

    @staticmethod
    def validate_custom_key(key: str) -> None:
        if not SECTION_KEY_RE.match(key):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Use key like custom.analytics, only lowercase letters, numbers, dot, dash and underscore",
            )

        if key.startswith("core."):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="core.* section keys are reserved",
            )


    @staticmethod
    def _consume_telegram_init_data_once(signed_fingerprint: str) -> None:
        """Reject replay of Telegram initData when binding a new WebApp device.

        Existing bound devices authenticate with their long-lived device token,
        so replay protection is only consumed for the initial device binding.
        """
        digest = hashlib.sha256(str(signed_fingerprint or "").encode("utf-8")).hexdigest()
        ttl = max(60, int(settings.TELEGRAM_WEBAPP_INIT_DATA_MAX_AGE_SECONDS or 900))
        key = valkey_key("employee_webapp", "telegram_init_data", "used", digest)

        try:
            accepted = bool(valkey_client.set(key, "1", nx=True, ex=ttl))
        except ValkeyError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Employee WebApp replay protection is temporarily unavailable",
            ) from exc

        if not accepted:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Telegram WebApp initData has already been used for device binding",
            )

    @staticmethod
    def authenticate_telegram_webapp(
        db: Session,
        init_data: str,
        device_token: str | None = None,
        metadata: dict[str, Any] | None = None,
        geo: dict[str, Any] | None = None,
        ip_address: str | None = None,
        user_agent: str | None = None,
    ) -> dict[str, Any]:
        verified = TelegramBotService(db).verify_webapp_init_data(init_data)

        if not verified:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid Telegram WebApp initData",
            )

        telegram_user = verified.get("user") or {}
        telegram_user_id = telegram_user.get("id")

        if not telegram_user_id:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Telegram user id not found",
            )

        account = (
            db.query(TelegramAccount)
            .filter(
                TelegramAccount.telegram_user_id == str(telegram_user_id),
                TelegramAccount.is_verified.is_(True),
            )
            .first()
        )

        if not account:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Telegram account is not linked",
            )

        user = db.query(User).filter(User.id == account.user_id).first()
        if not user or not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Linked user is inactive",
            )

        require_geo_if_role_requires_it(
            db,
            user,
            geo,
            action="Employee WebApp authorization",
        )

        if not (device_token or "").strip():
            EmployeeWebAppService._consume_telegram_init_data_once(
                str(verified.get("hash") or "")
            )

        webapp_metadata = {
            "telegram_username": telegram_user.get("username"),
            "telegram_first_name": telegram_user.get("first_name"),
            "telegram_last_name": telegram_user.get("last_name"),
            "telegram_language_code": telegram_user.get("language_code"),
            "telegram_auth_date": verified.get("auth_date"),
            "telegram_query_id": verified.get("query_id"),
            "webapp": metadata or {},
            "geo": geo,
            "ip_address": ip_address,
            "user_agent": user_agent,
        }

        now = datetime.now(UTC)
        token = (device_token or "").strip()

        if token:
            session = EmployeeWebAppService.get_active_session_by_token(db, token)

            if (
                not session
                or session.user_id != user.id
                or str(session.telegram_user_id) != str(telegram_user_id)
            ):
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Employee WebApp device token is invalid or revoked",
                )

            session.metadata_json = {
                **(session.metadata_json or {}),
                "last_validation": webapp_metadata,
            }
            session.last_seen_at = now
            db.commit()

            audit_event(
                action="EMPLOYEE_WEBAPP_DEVICE_VALIDATED",
                entity_type="employee_webapp_session",
                entity_id=session.session_id,
                entity_name=user.username,
                metadata={
                    "user_id": user.id,
                    "telegram_user_id": str(telegram_user_id),
                    "auth_method": "telegram_webapp_device_token",
                    **webapp_metadata,
                },
            )

            return {
                "token": token,
                "token_type": "employee_webapp",
                "expires_at": session.expires_at,
                "device_bound": True,
                "device_session_id": session.session_id,
                "user": EmployeeWebAppService.serialize_webapp_user(user, telegram_user_id),
            }

        EmployeeWebAppService.revoke_employee_webapp_devices(
            db=db,
            user_id=user.id,
            reason="new_device_binding",
            except_session_id=None,
        )

        token = secrets.token_urlsafe(48)
        expires_at = now + timedelta(days=30)
        session = EmployeeWebAppSession(
            session_id=secrets.token_urlsafe(24),
            user_id=user.id,
            telegram_user_id=str(telegram_user_id),
            token_hash=hash_token(token),
            status="active",
            scope="employee_webapp",
            auth_method="telegram_webapp_device",
            metadata_json={
                **webapp_metadata,
                "device_binding": {
                    "bound_at": now.isoformat(),
                    "policy": "single_active_device_per_user",
                    "storage": "telegram_secure_storage",
                },
            },
            expires_at=expires_at,
            last_seen_at=now,
        )

        db.add(session)
        db.commit()

        audit_event(
            action="EMPLOYEE_WEBAPP_DEVICE_BOUND",
            entity_type="employee_webapp_session",
            entity_id=session.session_id,
            entity_name=user.username,
            metadata={
                "user_id": user.id,
                "telegram_user_id": str(telegram_user_id),
                "auth_method": "telegram_webapp_device_binding",
                **webapp_metadata,
            },
        )

        audit_event(
            action="EMPLOYEE_WEBAPP_LOGIN",
            entity_type="employee_webapp_session",
            entity_id=session.session_id,
            entity_name=user.username,
            metadata={
                "user_id": user.id,
                "telegram_user_id": str(telegram_user_id),
                "auth_method": "telegram_webapp",
                **webapp_metadata,
            },
        )

        return {
            "token": token,
            "token_type": "employee_webapp",
            "expires_at": expires_at,
            "device_bound": True,
            "device_session_id": session.session_id,
            "user": EmployeeWebAppService.serialize_webapp_user(user, telegram_user_id),
        }


    @staticmethod
    def serialize_webapp_user(user: User, telegram_user_id: str | int) -> dict[str, Any]:
        return {
            "id": user.id,
            "username": user.username,
            "full_name": user.full_name,
            "role_id": user.role_id,
            "language": getattr(user, "language", None) or "ru",
            "telegram_user_id": str(telegram_user_id),
        }

    @staticmethod
    def revoke_employee_webapp_devices(
        db: Session,
        user_id: int,
        reason: str = "revoked",
        except_session_id: str | None = None,
    ) -> int:
        query = db.query(EmployeeWebAppSession).filter(
            EmployeeWebAppSession.user_id == user_id,
            EmployeeWebAppSession.scope == "employee_webapp",
            EmployeeWebAppSession.status == "active",
        )

        if except_session_id:
            query = query.filter(EmployeeWebAppSession.session_id != except_session_id)

        sessions = query.all()
        now = datetime.now(UTC)

        for session in sessions:
            session.status = "revoked"
            session.revoked_at = now
            session.metadata_json = {
                **(session.metadata_json or {}),
                "revoked_reason": reason,
                "revoked_at": now.isoformat(),
            }

        if sessions:
            db.commit()

        return len(sessions)

    @staticmethod
    def get_active_session_by_token(db: Session, token: str) -> EmployeeWebAppSession | None:
        if not token:
            return None

        session = (
            db.query(EmployeeWebAppSession)
            .filter(
                EmployeeWebAppSession.token_hash == hash_token(token),
                EmployeeWebAppSession.status == "active",
            )
            .first()
        )

        if not session:
            return None

        if session.expires_at and session.expires_at <= datetime.now(UTC):
            session.status = "expired"
            db.commit()
            return None

        session.last_seen_at = datetime.now(UTC)
        db.commit()

        return session

    @staticmethod
    def security_descriptor() -> dict[str, Any]:
        return {
            "session_scope": "employee_webapp",
            "site_access_token_accepted": False,
            "admin_api_access": False,
            "qr_auth_status": "enabled",
            "telegram_init_data_required": True,
            "secure_storage_required": True,
            "single_active_device_per_user": True,
            "note": "Employee WebApp sessions are intentionally separated from regular site sessions.",
        }
