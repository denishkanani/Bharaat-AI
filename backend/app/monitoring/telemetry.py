from __future__ import annotations

import subprocess
from collections import deque
from dataclasses import dataclass
from time import time

import psutil

from app.schemas.contracts import HardwareTelemetrySchema


@dataclass
class LatencyRecord:
    timestamp: float
    model_id: str
    ttft_ms: float
    total_time_ms: float
    tokens_per_second: float
    model_load_ms: float
    status: str


class PerformanceMonitor:
    def __init__(self, max_samples: int = 500) -> None:
        self._samples: deque[LatencyRecord] = deque(maxlen=max_samples)
        self.active_queue_length: int = 0

    def record(self, item: LatencyRecord) -> None:
        self._samples.appendleft(item)

    def probe_hardware(self) -> HardwareTelemetrySchema:
        vm = psutil.virtual_memory()
        gpu_avail = False
        gpu_name: str | None = None
        gpu_util = 0.0
        vram_used = 0.0
        vram_total = 0.0

        try:
            proc = subprocess.run(
                [
                    "nvidia-smi",
                    "--query-gpu=name,utilization.gpu,memory.used,memory.total",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                text=True,
                timeout=1.5,
                check=True,
            )
            line = proc.stdout.strip().splitlines()[0]
            name, util, used_mb, total_mb = [p.strip() for p in line.split(",")]
            gpu_avail = True
            gpu_name = name
            gpu_util = float(util)
            vram_used = round(float(used_mb) / 1024.0, 2)
            vram_total = round(float(total_mb) / 1024.0, 2)
        except Exception:
            gpu_avail = False

        return HardwareTelemetrySchema(
            cpu_cores=psutil.cpu_count(logical=True) or 1,
            cpu_utilization_pct=psutil.cpu_percent(interval=0.05),
            ram_used_gb=round(vm.used / (1024**3), 2),
            ram_total_gb=round(vm.total / (1024**3), 2),
            gpu_available=gpu_avail,
            gpu_name=gpu_name,
            gpu_utilization_pct=gpu_util,
            gpu_vram_used_gb=vram_used,
            gpu_vram_total_gb=vram_total,
            queue_length=self.active_queue_length,
        )

    def summary(self) -> dict[str, float | int]:
        total = len(self._samples)
        if total == 0:
            return {
                "total_requests": 0,
                "avg_ttft_ms": 0.0,
                "avg_total_time_ms": 0.0,
                "avg_tokens_per_second": 0.0,
                "avg_model_load_ms": 0.0,
                "queue_length": self.active_queue_length,
                "failure_rate_pct": 0.0,
                "requests_per_minute": 0.0,
            }
        ok = [s for s in self._samples if s.status == "ok"]
        failed = total - len(ok)
        now = time()
        recent = [s for s in self._samples if now - s.timestamp <= 300]
        return {
            "total_requests": total,
            "avg_ttft_ms": round(sum(s.ttft_ms for s in ok) / max(1, len(ok)), 1),
            "avg_total_time_ms": round(sum(s.total_time_ms for s in ok) / max(1, len(ok)), 1),
            "avg_tokens_per_second": round(sum(s.tokens_per_second for s in ok) / max(1, len(ok)), 1),
            "avg_model_load_ms": round(sum(s.model_load_ms for s in self._samples) / total, 1),
            "queue_length": self.active_queue_length,
            "failure_rate_pct": round((failed / total) * 100.0, 2),
            "requests_per_minute": round(len(recent) / 5.0, 2),
        }


monitor = PerformanceMonitor()
