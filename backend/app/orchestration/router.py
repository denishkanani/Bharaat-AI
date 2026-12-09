from __future__ import annotations


def route_task_to_model(prompt: str, has_image: bool = False, has_audio: bool = False) -> dict[str, str]:
    lower = prompt.lower()
    if has_image:
        return {"task": "vision", "model": "qwen2.5-vl:7b"}
    if has_audio:
        return {"task": "audio_stt", "model": "whisper:faster-whisper-medium"}
    if any(k in lower for k in ("def ", "function ", "python", "sql", "typescript", "debug", "algorithm")):
        return {"task": "coding", "model": "qwen2.5-coder:7b"}
    if any(k in lower for k in ("prove", "integral", "derivative", "probability", "equation", "solve")):
        return {"task": "math_reasoning", "model": "deepseek-r1:14b"}
    return {"task": "text_general", "model": "qwen2.5:7b"}
