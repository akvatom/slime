"""Runtime module discovery and selection.

SLIME_ENABLED_MODULES controls which backend modules are loaded.
Examples:
    SLIME_ENABLED_MODULES=core,audit,demo
    SLIME_ENABLED_MODULES=core,demo
    SLIME_ENABLED_MODULES=*          # all discovered modules
    SLIME_ENABLED_MODULES=           # all discovered modules

The core module is always enabled because it contains auth, users, health,
platform/auth routes and other base primitives. Optional modules such as
constructor are enabled explicitly or by the default/all module set.
"""

from __future__ import annotations

import importlib
import logging
from functools import lru_cache
from pathlib import Path

from app.core.config import settings

logger = logging.getLogger(__name__)

MODULES_PACKAGE = "app.modules"
CORE_MODULE_KEY = "core"
CONSTRUCTOR_MODULE_KEY = "constructor"


def _parse_enabled_modules(raw: str | None) -> set[str] | None:
    if raw is None:
        return None

    normalized = raw.strip()
    if not normalized or normalized == "*":
        return None

    result = {
        item.strip()
        for item in normalized.split(",")
        if item.strip()
    }
    result.add(CORE_MODULE_KEY)
    return result


@lru_cache(maxsize=1)
def discover_module_keys() -> tuple[str, ...]:
    modules_dir = Path(__file__).resolve().parent
    keys = []

    for path in sorted(modules_dir.iterdir()):
        if not path.is_dir():
            continue
        if path.name.startswith("__"):
            continue
        if not (path / "manifest.py").exists():
            continue
        keys.append(path.name)

    if CORE_MODULE_KEY in keys:
        keys.remove(CORE_MODULE_KEY)
        keys.insert(0, CORE_MODULE_KEY)

    if CONSTRUCTOR_MODULE_KEY in keys:
        keys.remove(CONSTRUCTOR_MODULE_KEY)
        insert_at = 1 if keys and keys[0] == CORE_MODULE_KEY else 0
        keys.insert(insert_at, CONSTRUCTOR_MODULE_KEY)

    return tuple(keys)


@lru_cache(maxsize=1)
def get_enabled_module_keys() -> tuple[str, ...]:
    discovered = discover_module_keys()
    selected = _parse_enabled_modules(settings.SLIME_ENABLED_MODULES)

    if selected is None:
        return discovered

    unknown = sorted(selected - set(discovered))
    if unknown:
        raise RuntimeError(
            "Unknown modules in SLIME_ENABLED_MODULES: "
            + ",".join(unknown)
            + ". Discovered modules: "
            + ",".join(discovered)
        )

    return tuple(key for key in discovered if key in selected)


@lru_cache(maxsize=1)
def load_enabled_modules() -> tuple[dict, ...]:
    modules = []

    for module_key in get_enabled_module_keys():
        module = importlib.import_module(f"{MODULES_PACKAGE}.{module_key}.manifest")
        manifest = getattr(module, "module_manifest")
        modules.append(manifest)

    enabled_keys = {module["key"] for module in modules}
    missing_dependencies: list[str] = []

    for module in modules:
        for dependency in module.get("dependencies") or []:
            if dependency not in enabled_keys:
                missing_dependencies.append(f"{module['key']} -> {dependency}")

    if missing_dependencies:
        raise RuntimeError(
            "Enabled Slime modules have missing dependencies: "
            + ", ".join(sorted(missing_dependencies))
            + ". Update SLIME_ENABLED_MODULES or remove dependent modules from the bundle."
        )

    logger.info("Enabled Slime modules: %s", ",".join(module["key"] for module in modules))
    return tuple(modules)


def is_module_enabled(module_key: str) -> bool:
    return module_key in get_enabled_module_keys()


ENABLED_MODULES = list(load_enabled_modules())
