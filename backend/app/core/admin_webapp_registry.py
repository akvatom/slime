from app.core.registry_security import (
    normalize_required_flags,
    user_can_access_item,
)


class AdminWebAppRegistry:
    def __init__(self):
        self.pages = {}
        self.widgets = {}
        self.actions = {}
        self.providers = {}

    def _normalize_item(self, item: dict) -> dict:
        return {
            **item,
            "required_flags": normalize_required_flags(item),
        }

    def register_page(self, item: dict):
        self.pages[item["key"]] = self._normalize_item(item)

    def register_widget(self, item: dict):
        self.widgets[item["key"]] = self._normalize_item(item)

    def register_action(self, item: dict):
        self.actions[item["key"]] = self._normalize_item(item)

    def register_provider(self, item: dict):
        self.providers[item["key"]] = self._normalize_item(item)

    def _filter_items(self, items: dict, user_flags: set[str]) -> list[dict]:
        return [
            item
            for item in items.values()
            if user_can_access_item(item, user_flags)
        ]

    def payload_for_flags(self, user_flags: set[str]) -> dict:
        return {
            "pages": self._filter_items(self.pages, user_flags),
            "widgets": self._filter_items(self.widgets, user_flags),
            "actions": self._filter_items(self.actions, user_flags),
            "providers": self._filter_items(self.providers, user_flags),
        }


admin_webapp_registry = AdminWebAppRegistry()
