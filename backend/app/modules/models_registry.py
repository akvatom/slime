import importlib

from app.modules.registry import ENABLED_MODULES


def import_module_models() -> None:
    for module in ENABLED_MODULES:
        for model_path in module.get("models", []):
            importlib.import_module(model_path)


import_module_models()