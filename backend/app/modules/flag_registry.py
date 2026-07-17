"""Feature-flag declarations from enabled module manifests.

The flags engine itself is owned by the required core module, but the flags
are owned by the modules that declare them. This helper builds a normalized
view over ``module_manifest["flags"]`` without adding extra database columns.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any, Iterable


FlagDefinition = dict[str, Any]


def _enabled_modules() -> list[dict]:
    # Lazy import avoids a circular import during app.modules.registry startup:
    # core manifest -> flags router -> FlagService -> this module.
    from app.modules.registry import ENABLED_MODULES

    return ENABLED_MODULES


def _module_titles(modules: Iterable[dict] | None = None) -> dict[str, str]:
    result: dict[str, str] = {}

    for module in modules or _enabled_modules():
        key = str(module.get("key") or "").strip()
        if not key:
            continue

        result[key] = str(module.get("title") or key)

    return result


def normalize_flag_definition(
    item: dict,
    module: dict,
    module_titles: dict[str, str] | None = None,
) -> FlagDefinition:
    module_key = str(module.get("key") or "core").strip() or "core"
    titles = module_titles or _module_titles()
    source = str(item.get("module") or item.get("source") or module_key).strip() or module_key
    code = str(item.get("code") or "").strip()

    return {
        "code": code,
        "description": item.get("description"),
        "source": source,
        "module": source,
        "module_title": str(item.get("module_title") or titles.get(source) or source),
        "group": str(item.get("group") or source),
        "title": str(item.get("title") or code),
        "declared_by": module_key,
    }


def iter_declared_flags(modules: Iterable[dict] | None = None) -> list[FlagDefinition]:
    loaded_modules = list(modules or _enabled_modules())
    module_titles = _module_titles(loaded_modules)
    result: list[FlagDefinition] = []

    for module in loaded_modules:
        for item in module.get("flags") or []:
            normalized = normalize_flag_definition(item, module, module_titles)
            if normalized["code"]:
                result.append(normalized)

    return result


@lru_cache(maxsize=1)
def declared_flags_by_code() -> dict[str, FlagDefinition]:
    result: dict[str, FlagDefinition] = {}

    for item in iter_declared_flags():
        result[item["code"]] = item

    return result


def overlay_flag_metadata(flag) -> dict:
    declared = declared_flags_by_code().get(flag.code) or {}
    source = declared.get("source") or getattr(flag, "source", None) or "core"

    return {
        "id": flag.id,
        "code": flag.code,
        "description": declared.get("description", flag.description),
        "source": source,
        "module": declared.get("module", source),
        "module_title": declared.get("module_title", source),
        "group": declared.get("group", source),
        "title": declared.get("title", flag.code),
        "declared_by": declared.get("declared_by"),
        "created_at": flag.created_at,
    }
