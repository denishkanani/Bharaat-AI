from __future__ import annotations

from app.monitoring.telemetry import monitor
from app.orchestration.router import route_task_to_model
from app.storage.local_storage import ConfinedFileStorage


class ServiceContainer:
    def __init__(self) -> None:
        self.storage = ConfinedFileStorage()
        self.monitor = monitor

    def route_prompt(self, prompt: str) -> dict[str, str]:
        return route_task_to_model(prompt)


services = ServiceContainer()
