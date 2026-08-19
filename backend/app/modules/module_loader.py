"""Shared module manifest registry loader.

This loader owns generic manifest zones that are not specific to the
constructor runtime. Constructor-specific manifest loading lives in
``app.modules.constructor.loader``.
"""

from __future__ import annotations

from app.core.admin_webapp_registry import admin_webapp_registry
from app.core.employee_webapp_registry import employee_webapp_registry
from app.core.workload_guard import workload_guard_registry
from app.core.registry_security import (
    ADMIN_WEBAPP_ZONE,
    admin_webapp_allowed,
    normalize_zones,
)
from app.modules.registry import ENABLED_MODULES, is_module_enabled


def _with_zone(item: dict, module_key: str, zone: str) -> dict:
    zones = normalize_zones(item.get("zones"))
    zones.add(zone)

    return {
        **item,
        "module": module_key,
        "zones": sorted(zones),
    }


def register_admin_webapp_manifest(module_key: str, manifest: dict) -> None:
    admin_webapp = manifest.get("admin_webapp") or {}

    for page in admin_webapp.get("pages", []):
        item = _with_zone(page, module_key, ADMIN_WEBAPP_ZONE)

        if admin_webapp_allowed(item, kind="page", module_key=module_key):
            admin_webapp_registry.register_page(item)

    for widget in admin_webapp.get("widgets", []):
        item = _with_zone(widget, module_key, ADMIN_WEBAPP_ZONE)

        if admin_webapp_allowed(item, kind="widget", module_key=module_key):
            admin_webapp_registry.register_widget(item)

    for action in admin_webapp.get("actions", []):
        item = _with_zone(action, module_key, ADMIN_WEBAPP_ZONE)

        if admin_webapp_allowed(item, kind="action", module_key=module_key):
            admin_webapp_registry.register_action(item)

    for provider in admin_webapp.get("providers", []):
        item = _with_zone(provider, module_key, ADMIN_WEBAPP_ZONE)

        if admin_webapp_allowed(item, kind="provider", module_key=module_key):
            admin_webapp_registry.register_provider(item)


def register_employee_webapp_manifest(module_key: str, manifest: dict) -> None:
    employee_webapp = manifest.get("employee_webapp") or {}

    for section in employee_webapp.get("sections", []):
        employee_webapp_registry.register_section({
            **section,
            "module": module_key,
        })

    for card in employee_webapp.get("cards", []):
        employee_webapp_registry.register_card({
            **card,
            "module": module_key,
        })


def load_module_registries() -> None:
    """Load generic registries for all enabled modules.

    The optional constructor module is delegated to
    ``app.modules.constructor.loader`` so production builds can remove the
    constructor module without deleting this shared module-loader file.
    """

    workload_guard_registry.load_from_manifests(ENABLED_MODULES)

    for manifest in ENABLED_MODULES:
        module_key = manifest["key"]
        register_admin_webapp_manifest(module_key, manifest)
        register_employee_webapp_manifest(module_key, manifest)

    if is_module_enabled("constructor"):
        from app.modules.constructor.loader import load_constructor_registries

        load_constructor_registries(ENABLED_MODULES)

    from app.modules.transport_hooks import transport_hook_registry
    transport_hook_registry.load_from_manifests()
