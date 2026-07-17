"""Deny-by-default security helpers for the core admin WebApp registry."""

from __future__ import annotations

import logging
from collections.abc import Iterable
from typing import Any

logger = logging.getLogger(__name__)

ADMIN_WEBAPP_ZONE = "admin_webapp"


def normalize_zones(raw: Any) -> set[str]:
    if raw is None:
        return set()
    if isinstance(raw, str):
        return {raw.strip()} if raw.strip() else set()
    if isinstance(raw, Iterable):
        return {str(item).strip() for item in raw if str(item).strip()}
    return set()


def item_zones(item: dict[str, Any], inherited_zone: str | None = None) -> set[str]:
    zones = normalize_zones(item.get("zones"))
    zone = item.get("zone")
    if zone:
        zones.add(str(zone).strip())
    if inherited_zone:
        zones.add(inherited_zone)
    return zones


def is_security_reviewed(item: dict[str, Any]) -> bool:
    return bool(item.get("security_reviewed"))


def admin_webapp_allowed(item: dict[str, Any], *, kind: str, module_key: str) -> bool:
    key = item.get("key") or "<missing-key>"
    zones = item_zones(item, ADMIN_WEBAPP_ZONE)

    if ADMIN_WEBAPP_ZONE not in zones:
        logger.warning(
            "Denied admin WebApp %s %s from module %s: missing admin_webapp zone",
            kind,
            key,
            module_key,
        )
        return False

    if kind in {"action", "provider"} and not is_security_reviewed(item):
        logger.warning(
            "Denied admin WebApp %s %s from module %s: security_reviewed is required",
            kind,
            key,
            module_key,
        )
        return False

    return True


def normalize_required_flags(item: dict[str, Any]) -> list[str]:
    raw = (
        item.get("required_flags")
        or item.get("requiredFlag")
        or item.get("permissions")
        or item.get("flags")
        or []
    )
    if isinstance(raw, str):
        raw = [raw]
    return [str(flag).strip() for flag in raw if str(flag).strip()]


def user_can_access_item(item: dict[str, Any], user_flags: set[str]) -> bool:
    required_flags = item.get("required_flags") or []
    if isinstance(required_flags, str):
        required_flags = [required_flags]
    required = {str(flag).strip() for flag in required_flags if str(flag).strip()}
    return not required or required.issubset(user_flags)
