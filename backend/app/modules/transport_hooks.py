from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from typing import Any


logger = logging.getLogger(__name__)


class TransportHookRegistry:
    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._loaded = False
        self._inbound_handlers: list[tuple[str, Callable]] = []
        self._inbound_batch_handlers: list[tuple[str, Callable]] = []
        self._dispatchers: dict[str, Callable] = {}
        self._delivery_handlers: list[tuple[str, Callable]] = []
        self._capabilities: dict[tuple[str, str], str] = {}
        self._delivery_preparers: dict[str, Callable] = {}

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

    def register_capability(self, provider: str, capability: str, action: str) -> None:
        """One explicit action per provider/capability; never guess from action names."""
        if any(not isinstance(value, str) or not value.strip() for value in (provider, capability, action)):
            raise ValueError("Transport capability requires provider, capability and action")
        with self._lock:
            key = (provider, capability)
            if key in self._capabilities and self._capabilities[key] != action:
                raise ValueError(f"Conflicting transport capability: {provider}/{capability}")
            self._capabilities[key] = action

    def providers_for_capability(self, capability: str) -> tuple[str, ...]:
        self.load_from_manifests()
        with self._lock:
            return tuple(sorted(provider for provider, key in self._capabilities
                                if key == capability and provider in self._dispatchers))

    def supports_capability(self, provider: str, capability: str) -> bool:
        self.load_from_manifests()
        with self._lock:
            return (provider, capability) in self._capabilities and provider in self._dispatchers

    def dispatch_capability(self, provider: str, capability: str, payload: dict[str, Any], *, metadata: dict[str, Any] | None = None) -> Any:
        self.load_from_manifests()
        with self._lock:
            action = self._capabilities.get((provider, capability))
        if action is None:
            raise RuntimeError(f"Unsupported transport capability: {provider}/{capability}")
        return self.dispatch(provider, action, payload, metadata=metadata)

    def register_delivery_preparer(self, key: str, handler: Callable) -> None:
        with self._lock:
            if key in self._delivery_preparers and self._delivery_preparers[key] != handler:
                raise ValueError(f"Conflicting delivery preparer: {key}")
            self._delivery_preparers[key] = handler

    def prepare_delivery(self, provider: str, job: dict[str, Any]) -> dict[str, Any] | None:
        """Run a named pre-send hook; None means successful no-op, exceptions retry.

        Missing required hooks fail closed, including after a module is disabled.
        Ordinary jobs do not require a hook and are returned unchanged.
        """
        self.load_from_manifests()
        key = job.get("delivery_preparation")
        if not key:
            return job
        handler = self._delivery_preparers.get(key)
        if handler is None:
            logger.warning("Skipping transport delivery: missing preparer=%s provider=%s", key, provider)
            return None
        return handler(provider=provider, job=job)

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
            for manifest in ENABLED_MODULES:
                for method in manifest.get("transport_capabilities", []):
                    provider = method["provider"]
                    if provider not in self._dispatchers:
                        raise ValueError(f"Transport capability without dispatcher: {provider}")
                    capabilities = method["capabilities"]
                    if not isinstance(capabilities, (list, tuple)) or not capabilities:
                        raise ValueError(f"Transport capabilities must be a nonempty list: {provider}")
                    for capability in capabilities:
                        self.register_capability(provider, capability, method["action"])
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
            raise RuntimeError(f'No transport dispatcher is registered for "{provider}"')
        return dispatcher(action=action, payload=payload, metadata=metadata or {})

    def notify_delivery(self, provider: str, job: dict[str, Any], result: dict[str, Any] | None) -> bool:
        self.load_from_manifests()
        succeeded = True
        for module_key, handler in list(self._delivery_handlers):
            try:
                handler(provider=provider, job=job, result=result or {})
            except Exception as exc:
                # The transport must not resend an accepted external action,
                # but it must know local bookkeeping needs recovery.
                logger.warning("Transport receipt failed provider=%s module=%s error_type=%s", provider, module_key, type(exc).__name__)
                succeeded = False
        return succeeded


transport_hook_registry = TransportHookRegistry()
