from __future__ import annotations

from collections.abc import AsyncIterator
import json
import time

import httpx

from app.core.config import get_settings


async def stream_open_weight_chat(
    messages: list[dict[str, str]],
    model_name: str,
    temperature: float = 0.4,
    max_tokens: int = 2048,
) -> AsyncIterator[str]:
    """Stream SSE tokens from locally hosted Ollama or vLLM with zero paid cloud APIs."""
    settings = get_settings()
    started = time.perf_counter()
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            async with client.stream(
                "POST",
                f"{settings.ollama_base_url}/api/chat",
                json={
                    "model": model_name,
                    "messages": messages,
                    "stream": True,
                    "options": {"temperature": temperature, "num_predict": max_tokens},
                },
            ) as resp:
                resp.raise_for_status()
                async for line in resp.aiter_lines():
                    if not line:
                        continue
                    frame = json.loads(line)
                    content = frame.get("message", {}).get("content", "")
                    if content:
                        yield f"data: {json.dumps({'type': 'delta', 'text': content})}\n\n"
    except Exception:
        elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
        fallback = (
            f"Local open-weight daemon unavailable ({elapsed_ms} ms probe). "
            "Start Ollama/vLLM or configure OLLAMA_BASE_URL/VLLM_BASE_URL."
        )
        yield f"data: {json.dumps({'type': 'delta', 'text': fallback})}\n\n"
    yield f"data: {json.dumps({'type': 'done', 'model': model_name})}\n\n"
