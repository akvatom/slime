"""Load shared registry zones from the enabled core manifest."""

from __future__ import annotations

from app.core.admin_webapp_registry import admin_webapp_registry
from app.core.registry_security import ADMIN_WEBAPP_ZONE, admin_webapp_allowed, normalize_zones
from app.modules.registry import ENABLED_MODULES


def _with_zone(item: dict, module_key: str, zone: str) -> dict:
    zones = normalize_zones(item.get("zones"))
    zones.add(zone)
    return {**item, "module": module_key, "zones": sorted(zones)}


def register_admin_webapp_manifest(module_key: str, manifest: dict) -> None:
    admin_webapp = manifest.get("admin_webapp") or {}

    for kind, registry_method in (
        ("page", admin_webapp_registry.register_page),
        ("widget", admin_webapp_registry.register_widget),
        ("action", admin_webapp_registry.register_action),
        ("provider", admin_webapp_registry.register_provider),
    ):
        for entry in admin_webapp.get(f"{kind}s", []):
            item = _with_zone(entry, module_key, ADMIN_WEBAPP_ZONE)
            if admin_webapp_allowed(item, kind=kind, module_key=module_key):
                registry_method(item)


def load_module_registries() -> None:
    for manifest in ENABLED_MODULES:
        register_admin_webapp_manifest(manifest["key"], manifest)
