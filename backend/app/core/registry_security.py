"""Security helpers for module-exposed constructor and WebApp registries.

The important rule is deny-by-default:
- public constructor data is exposed only from the ``public_constructor`` manifest zone;
- public constructor providers/actions must be explicitly marked as public safe and reviewed;
- admin WebApp items are exposed only from the ``admin_webapp`` manifest zone;
- internal/private items are never copied into the public constructor registry.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable
from typing import Any

logger = logging.getLogger(__name__)

PUBLIC_CONSTRUCTOR_ZONE = "public_constructor"
ADMIN_WEBAPP_ZONE = "admin_webapp"
SENSITIVE_PUBLIC_KINDS = {"action", "provider", "node"}

INTERNAL_VISIBILITY_VALUES = {
    "internal",
    "private",
    "admin",
    "admin_webapp",
}


def normalize_zones(raw: Any) -> set[str]:
    if raw is None:
        return set()

    if isinstance(raw, str):
        return {raw.strip()} if raw.strip() else set()

    if isinstance(raw, Iterable):
        return {
            str(item).strip()
            for item in raw
            if str(item).strip()
        }

    return set()


def item_zones(item: dict[str, Any], inherited_zone: str | None = None) -> set[str]:
    zones = normalize_zones(item.get("zones"))
    zone = item.get("zone")

    if zone:
        zones.add(str(zone).strip())

    if inherited_zone:
        zones.add(inherited_zone)

    return zones


def is_internal_item(item: dict[str, Any]) -> bool:
    visibility = str(item.get("visibility") or "").strip().lower()
    return bool(item.get("internal")) or visibility in INTERNAL_VISIBILITY_VALUES


def is_security_reviewed(item: dict[str, Any]) -> bool:
    return bool(item.get("security_reviewed"))


def is_public_safe(item: dict[str, Any]) -> bool:
    return bool(item.get("public_safe"))


def public_constructor_allowed(
    item: dict[str, Any],
    *,
    kind: str,
    module_key: str,
) -> bool:
    """Return True when an item may be copied into public constructor registry.

    Nodes/components/conditions are allowed by being inside the public_constructor
    zone. Providers, module actions, and executable nodes are data/action boundaries, so they also
    require explicit public_safe + security_reviewed markers.
    """

    key = item.get("key") or "<missing-key>"
    zones = item_zones(item, PUBLIC_CONSTRUCTOR_ZONE)

    if PUBLIC_CONSTRUCTOR_ZONE not in zones:
        logger.warning(
            "Denied %s %s from module %s: missing public_constructor zone",
            kind,
            key,
            module_key,
        )
        return False

    if is_internal_item(item):
        logger.warning(
            "Denied %s %s from module %s: internal items cannot enter public constructor",
            kind,
            key,
            module_key,
        )
        return False

    if kind in SENSITIVE_PUBLIC_KINDS:
        if not is_public_safe(item) or not is_security_reviewed(item):
            logger.warning(
                "Denied public constructor %s %s from module %s: public_safe and security_reviewed are required",
                kind,
                key,
                module_key,
            )
            return False

    return True


def admin_webapp_allowed(
    item: dict[str, Any],
    *,
    kind: str,
    module_key: str,
) -> bool:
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

    if not required:
        return True

    return required.issubset(user_flags)
