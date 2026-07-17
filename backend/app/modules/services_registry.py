import importlib

from app.modules.registry import ENABLED_MODULES


def resolve_dotted_path(path: str):
    module_path, attr_name = path.rsplit(".", 1)
    module = importlib.import_module(module_path)
    return getattr(module, attr_name)


def get_declared_services() -> dict[str, list[type]]:
    result: dict[str, list[type]] = {}

    for module in ENABLED_MODULES:
        module_key = module["key"]
        result[module_key] = []

        for service_path in module.get("services", []):
            result[module_key].append(resolve_dotted_path(service_path))

    return result