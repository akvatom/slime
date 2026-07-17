"""Runtime discovery for the Slime Core-only bundle."""

from __future__ import annotations

import importlib
import logging
from functools import lru_cache
from pathlib import Path

from app.core.config import settings

logger = logging.getLogger(__name__)

MODULES_PACKAGE = "app.modules"
CORE_MODULE_KEY = "core"


@lru_cache(maxsize=1)
def discover_module_keys() -> tuple[str, ...]:
    modules_dir = Path(__file__).resolve().parent
    keys = [
        path.name
        for path in sorted(modules_dir.iterdir())
        if path.is_dir()
        and not path.name.startswith("__")
        and (path / "manifest.py").exists()
    ]

    if CORE_MODULE_KEY not in keys:
        raise RuntimeError("The required core module is missing from this bundle")

    if keys != [CORE_MODULE_KEY]:
        raise RuntimeError(
            "Slime Core 1.0 accepts only the core module. Discovered: "
            + ",".join(keys)
        )

    return (CORE_MODULE_KEY,)


@lru_cache(maxsize=1)
def get_enabled_module_keys() -> tuple[str, ...]:
    discovered = discover_module_keys()
    raw = (settings.SLIME_ENABLED_MODULES or "core").strip()
    selected = {item.strip() for item in raw.split(",") if item.strip()}

    if raw in {"", "*"}:
        selected = {CORE_MODULE_KEY}

    selected.add(CORE_MODULE_KEY)
    unknown = sorted(selected - {CORE_MODULE_KEY})
    if unknown:
        raise RuntimeError(
            "Slime Core 1.0 does not contain optional modules: "
            + ",".join(unknown)
        )

    return discovered


@lru_cache(maxsize=1)
def load_enabled_modules() -> tuple[dict, ...]:
    modules = []
    for module_key in get_enabled_module_keys():
        module = importlib.import_module(f"{MODULES_PACKAGE}.{module_key}.manifest")
        modules.append(getattr(module, "module_manifest"))

    logger.info("Enabled Slime modules: core")
    return tuple(modules)


def is_module_enabled(module_key: str) -> bool:
    return module_key == CORE_MODULE_KEY


ENABLED_MODULES = list(load_enabled_modules())
