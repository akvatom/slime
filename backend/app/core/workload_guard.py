from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Iterable


@dataclass
class GuardSnapshot:
    name: str
    capacity: int
    active: int
    waiting: int
    accepted_total: int
    rejected_total: int
    max_active_observed: int
    wait_timeout_ms: int

    def as_dict(self) -> dict[str, int | str]:
        return {
            "name": self.name,
            "capacity": self.capacity,
            "active": self.active,
            "waiting": self.waiting,
            "accepted_total": self.accepted_total,
            "rejected_total": self.rejected_total,
            "max_active_observed": self.max_active_observed,
            "wait_timeout_ms": self.wait_timeout_ms,
        }


class AsyncConcurrencyGuard:
    """Event-loop-side admission guard for expensive synchronous HTTP work."""

    def __init__(self, name: str, capacity: int, wait_timeout_ms: int):
        self.name = str(name)
        self.capacity = max(1, int(capacity))
        self.wait_timeout_ms = max(0, int(wait_timeout_ms))
        self._semaphore = asyncio.Semaphore(self.capacity)
        self.active = 0
        self.waiting = 0
        self.accepted_total = 0
        self.rejected_total = 0
        self.max_active_observed = 0

    async def acquire(self) -> bool:
        self.waiting += 1
        try:
            timeout = max(0.001, self.wait_timeout_ms / 1000.0)
            try:
                await asyncio.wait_for(self._semaphore.acquire(), timeout=timeout)
            except TimeoutError:
                self.rejected_total += 1
                return False

            self.active += 1
            self.accepted_total += 1
            self.max_active_observed = max(self.max_active_observed, self.active)
            return True
        finally:
            self.waiting = max(0, self.waiting - 1)

    def release(self) -> None:
        if self.active <= 0:
            return
        self.active -= 1
        self._semaphore.release()

    def snapshot(self) -> GuardSnapshot:
        return GuardSnapshot(
            name=self.name,
            capacity=self.capacity,
            active=self.active,
            waiting=self.waiting,
            accepted_total=self.accepted_total,
            rejected_total=self.rejected_total,
            max_active_observed=self.max_active_observed,
            wait_timeout_ms=self.wait_timeout_ms,
        )


@dataclass(frozen=True)
class WorkloadGuardRule:
    name: str
    path_prefix: str
    methods: frozenset[str]
    exclude_paths: frozenset[str]
    response_code: str
    response_message: str
    response_source: str
    guard: AsyncConcurrencyGuard

    def matches(self, method: str, path: str) -> bool:
        normalized_path = str(path or "")
        if normalized_path in self.exclude_paths:
            return False
        if not normalized_path.startswith(self.path_prefix):
            return False
        return str(method or "").upper() in self.methods


class WorkloadGuardRegistry:
    """Generic manifest-driven admission control shared by optional modules.

    Core owns the primitive/middleware; optional modules only declare their
    rules in manifests. This keeps core from hard-importing Helpdesk or any
    other optional module while still protecting shared FastAPI/DB capacity.
    """

    def __init__(self):
        self._rules: list[WorkloadGuardRule] = []
        self._by_name: dict[str, WorkloadGuardRule] = {}

    def clear(self) -> None:
        self._rules.clear()
        self._by_name.clear()

    def register(
        self,
        *,
        name: str,
        path_prefix: str,
        methods: Iterable[str],
        capacity: int,
        wait_timeout_ms: int,
        exclude_paths: Iterable[str] | None = None,
        response_code: str | None = None,
        response_message: str | None = None,
        response_source: str | None = None,
    ) -> None:
        normalized_name = str(name or "").strip()
        normalized_prefix = str(path_prefix or "").strip()
        if not normalized_name or not normalized_prefix.startswith("/"):
            raise ValueError("Workload guard requires a name and absolute path_prefix")
        if normalized_name in self._by_name:
            raise ValueError(f"Duplicate workload guard: {normalized_name}")

        rule = WorkloadGuardRule(
            name=normalized_name,
            path_prefix=normalized_prefix,
            methods=frozenset(str(item).upper() for item in methods if str(item).strip()),
            exclude_paths=frozenset(str(item) for item in (exclude_paths or []) if str(item).strip()),
            response_code=str(response_code or f"{normalized_name}_capacity_busy"),
            response_message=str(response_message or "Request capacity is busy; retry shortly"),
            response_source=str(response_source or normalized_name.replace("_", "-")),
            guard=AsyncConcurrencyGuard(normalized_name, capacity, wait_timeout_ms),
        )
        if not rule.methods:
            raise ValueError(f"Workload guard {normalized_name} has no methods")
        self._rules.append(rule)
        self._by_name[normalized_name] = rule

    def load_from_manifests(self, manifests: Iterable[dict]) -> None:
        self.clear()
        for manifest in manifests:
            for item in manifest.get("workload_guards") or []:
                self.register(**item)

    def matching(self, method: str, path: str) -> list[WorkloadGuardRule]:
        return [rule for rule in self._rules if rule.matches(method, path)]

    def snapshot(self) -> dict[str, dict[str, int | str]]:
        return {
            name: rule.guard.snapshot().as_dict()
            for name, rule in self._by_name.items()
        }

    def snapshot_one(self, name: str) -> dict[str, int | str] | None:
        rule = self._by_name.get(str(name))
        return rule.guard.snapshot().as_dict() if rule else None


workload_guard_registry = WorkloadGuardRegistry()
