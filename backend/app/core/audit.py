"""Kernel-safe audit facade.

Core code may call audit_event without importing the optional audit module at
import time. When the audit module is disabled or removed from a production
bundle, this function becomes a no-op instead of breaking core startup.
"""

from __future__ import annotations

import logging
from functools import lru_cache
from typing import Any

from app.core.config import settings

logger = logging.getLogger(__name__)


def _module_enabled_from_settings(module_key: str) -> bool:
    raw = settings.SLIME_ENABLED_MODULES
    if raw is None:
        return True

    normalized = raw.strip()
    if not normalized or normalized == "*":
        return True

    return module_key in {item.strip() for item in normalized.split(",") if item.strip()}


@lru_cache(maxsize=1)
def _get_audit_event_impl():
    if not _module_enabled_from_settings("audit"):
        return None

    try:
        from app.modules.audit.audit import audit_event as audit_event_impl

        return audit_event_impl
    except ModuleNotFoundError as exc:
        logger.info("audit_module_unavailable_noop error=%s", exc)
        return None


def audit_event(
    action: str,
    entity_type: str | None = None,
    entity_id: str | int | None = None,
    entity_name: str | None = None,
    old_data: dict[str, Any] | None = None,
    new_data: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    impl = _get_audit_event_impl()
    if impl is None:
        return

    impl(
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        entity_name=entity_name,
        old_data=old_data,
        new_data=new_data,
        metadata=metadata,
    )
