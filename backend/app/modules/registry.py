"""Runtime module manifest discovery and loading.

``app.modules.selection`` owns the lightweight enabled/disabled decision.
This module loads manifests only for callers that actually need manifest
metadata. Keeping those responsibilities separate prevents workers from
importing every Slime router/runtime merely to call ``is_module_enabled``.
"""

from __future__ import annotations

import importlib
import logging
from functools import lru_cache

from app.modules.selection import (
    CONSTRUCTOR_MODULE_KEY,
    CORE_MODULE_KEY,
    MODULES_PACKAGE,
    _parse_enabled_modules,
    discover_module_keys,
    get_enabled_module_keys,
    is_module_enabled,
)

logger = logging.getLogger(__name__)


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


ENABLED_MODULES = list(load_enabled_modules())
