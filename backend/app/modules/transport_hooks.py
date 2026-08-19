from __future__ import annotations

import threading
from collections.abc import Callable
from typing import Any


class TransportHookRegistry:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._loaded = False
        self._inbound_handlers: list[tuple[str, Callable]] = []
        self._inbound_batch_handlers: list[tuple[str, Callable]] = []
        self._dispatchers: dict[str, Callable] = {}
        self._delivery_handlers: list[tuple[str, Callable]] = []

    def register_inbound_handler(self, module_key: str, handler: Callable) -> None:
        with self._lock:
            if any(key == module_key and existing == handler for key, existing in self._inbound_handlers):
                return
            self._inbound_handlers.append((module_key, handler))

    def register_inbound_batch_handler(self, module_key: str, handler: Callable) -> None:
        with self._lock:
            if any(key == module_key and existing == handler for key, existing in self._inbound_batch_handlers):
                return
            self._inbound_batch_handlers.append((module_key, handler))

    def register_dispatcher(self, provider: str, dispatcher: Callable) -> None:
        with self._lock:
            self._dispatchers[str(provider)] = dispatcher

    def register_delivery_handler(self, module_key: str, handler: Callable) -> None:
        with self._lock:
            if any(key == module_key and existing == handler for key, existing in self._delivery_handlers):
                return
            self._delivery_handlers.append((module_key, handler))

    def load_from_manifests(self) -> None:
        with self._lock:
            if self._loaded:
                return
            from app.modules.registry import ENABLED_MODULES
            for manifest in ENABLED_MODULES:
                register = manifest.get("register_transport_hooks")
                if callable(register):
                    register(self)
            self._loaded = True

    def handle_inbound(self, provider: str, db, payload: dict[str, Any]) -> dict[str, Any] | None:
        self.load_from_manifests()
        for _module_key, handler in list(self._inbound_handlers):
            result = handler(provider=provider, db=db, payload=payload)
            if isinstance(result, dict) and result.get("handled"):
                return result
        return None

    def handle_inbound_batch(self, provider: str, db, payloads: list[dict[str, Any]]) -> dict[int, dict[str, Any]]:
        self.load_from_manifests()
        handled: dict[int, dict[str, Any]] = {}
        for _module_key, handler in list(self._inbound_batch_handlers):
            result = handler(provider=provider, db=db, payloads=payloads)
            if not isinstance(result, dict):
                continue
            for index, item in result.items():
                try:
                    idx = int(index)
                except (TypeError, ValueError):
                    continue
                if isinstance(item, dict) and item.get("handled"):
                    handled[idx] = item
        return handled

    def dispatch(self, provider: str, action: str, payload: dict[str, Any], *, metadata: dict[str, Any] | None = None) -> Any:
        self.load_from_manifests()
        dispatcher = self._dispatchers.get(str(provider))
        if not dispatcher:
            raise RuntimeError(f'No Helpdesk transport dispatcher is registered for "{provider}"')
        return dispatcher(action=action, payload=payload, metadata=metadata or {})

    def notify_delivery(self, provider: str, job: dict[str, Any], result: dict[str, Any] | None) -> None:
        self.load_from_manifests()
        for _module_key, handler in list(self._delivery_handlers):
            try:
                handler(provider=provider, job=job, result=result or {})
            except Exception:
                # Delivery bookkeeping must never break the transport worker.
                continue


transport_hook_registry = TransportHookRegistry()
