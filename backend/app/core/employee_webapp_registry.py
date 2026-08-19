CORE_EMPLOYEE_WEBAPP_SECTION_KEYS = [
    "core.home",
    "core.sessions",
    "core.notifications",
    "core.settings",
]

CORE_EMPLOYEE_WEBAPP_QUICK_SECTION_KEYS = [
    "core.home",
    "core.sessions",
    "core.notifications",
    "core.settings",
]

CORE_EMPLOYEE_WEBAPP_EDITABLE_SECTION_KEYS = [
    "core.home",
]

CORE_EMPLOYEE_WEBAPP_QR_CARD_KEY = "core.home.qr_auth"


class EmployeeWebAppRegistry:
    def __init__(self):
        self.sections = {}
        self.cards = {}

    def register_section(self, item: dict):
        key = item["key"]
        source = item.get("source") or "module"
        readonly = item.get("readonly", True)

        self.sections[key] = {
            "key": key,
            "title": item.get("title") or item.get("name") or key,
            "name": item.get("name") or item.get("title") or key,
            "description": item.get("description"),
            "icon": item.get("icon") or "circle",
            "component_type": item.get("component_type") or "module.section",
            "source": source,
            "module": item.get("module"),
            "readonly": readonly,
            "required": bool(item.get("required", False)),
            "default_order": item.get("default_order", 1000),
            "default_enabled": bool(item.get("default_enabled", source == "core")),
            "content_schema": item.get("content_schema") or {},
            "preview_data": item.get("preview_data") or {},
        }

    def register_card(self, item: dict):
        key = item["key"]
        source = item.get("source") or "module"

        self.cards[key] = {
            "key": key,
            "title": item.get("title") or item.get("name") or key,
            "name": item.get("name") or item.get("title") or key,
            "description": item.get("description"),
            "icon": item.get("icon") or "square",
            "component_type": item.get("component_type") or "module.card",
            "source": source,
            "module": item.get("module"),
            "readonly": bool(item.get("readonly", True)),
            "required": bool(item.get("required", False)),
            "default_order": item.get("default_order", 1000),
            "default_enabled": bool(item.get("default_enabled", False)),
            "target_sections": item.get("target_sections") or ["core.home"],
            "content_schema": item.get("content_schema") or {},
            "preview_data": item.get("preview_data") or {},
        }

    def list_sections(self) -> list[dict]:
        return sorted(
            self.sections.values(),
            key=lambda item: (
                item.get("default_order", 1000),
                item.get("title") or item["key"],
            ),
        )

    def list_cards(self) -> list[dict]:
        return sorted(
            self.cards.values(),
            key=lambda item: (
                item.get("default_order", 1000),
                item.get("title") or item["key"],
            ),
        )

    def get_section(self, key: str) -> dict | None:
        return self.sections.get(key)

    def get_card(self, key: str) -> dict | None:
        return self.cards.get(key)

    def default_cards_for_section(self, section_key: str) -> list[dict]:
        cards = []

        for card in self.list_cards():
            targets = card.get("target_sections") or []
            is_target = section_key in targets or "*" in targets
            if not is_target:
                continue

            if card.get("default_enabled") or card.get("required"):
                cards.append({
                    "key": card["key"],
                    "enabled": True,
                    "order": card.get("default_order", len(cards)),
                    "required": bool(card.get("required")),
                })

        return sorted(cards, key=lambda item: (item.get("order", 1000), item["key"]))


employee_webapp_registry = EmployeeWebAppRegistry()
