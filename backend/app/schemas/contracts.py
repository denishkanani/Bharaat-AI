from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class ChatMessageIn(BaseModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1, max_length=64000)


class ChatRequest(BaseModel):
    messages: list[ChatMessageIn] = Field(min_length=1, max_length=64)
    model_name: str | None = Field(default=None, max_length=120)
    routing_mode: Literal["auto", "manual"] = "auto"
    temperature: float = Field(default=0.4, ge=0.0, le=2.0)
    max_tokens: int = Field(default=2048, ge=64, le=32768)
    stream: bool = True


class OptimizationConfigSchema(BaseModel):
    quantization: Literal["FP16", "Q8_0", "Q6_K", "Q4_K_M", "AWQ-4bit", "GPTQ-4bit", "NF4"] = "Q4_K_M"
    kv_cache_enabled: bool = True
    kv_cache_max_gb: float = Field(default=2.0, ge=0.25, le=32.0)
    continuous_batching: bool = True
    max_batch_size: int = Field(default=8, ge=1, le=128)
    model_caching_enabled: bool = True
    flash_attention: bool = True
    gpu_memory_utilization: float = Field(default=0.85, ge=0.4, le=0.95)
    streaming_enabled: bool = True
    async_concurrency: int = Field(default=6, ge=1, le=64)


class HardwareTelemetrySchema(BaseModel):
    cpu_cores: int
    cpu_utilization_pct: float
    ram_used_gb: float
    ram_total_gb: float
    gpu_available: bool
    gpu_name: str | None = None
    gpu_utilization_pct: float = 0.0
    gpu_vram_used_gb: float = 0.0
    gpu_vram_total_gb: float = 0.0
    queue_length: int = 0


class JobSubmissionOut(BaseModel):
    task_id: str
    queue: str
    status: str
