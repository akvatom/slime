"""Lightweight module selection helpers.

This module intentionally does *not* import module manifests. Workers and
cross-module helpers can safely ask whether a module is enabled without
triggering the full Slime module registry (and all of its router/runtime
imports) during process startup.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from app.core.config import settings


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
    keys: list[str] = []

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


def is_module_enabled(module_key: str) -> bool:
    return module_key in get_enabled_module_keys()
