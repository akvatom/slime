"""Compatibility facade for code paths that emit optional audit events.

Slime Core 1.0 does not include the audit module, so event emission is a no-op.
"""

from typing import Any


def audit_event(
    action: str,
    entity_type: str | None = None,
    entity_id: str | int | None = None,
    entity_name: str | None = None,
    old_data: dict[str, Any] | None = None,
    new_data: dict[str, Any] | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    return None
