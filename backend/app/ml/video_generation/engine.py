from __future__ import annotations


def build_video_generation_job(
    prompt: str,
    mode: str = "text-to-video",
    checkpoint: str = "wan2.1_t2v_1.3B_bf16.safetensors",
    frames: int = 49,
    fps: int = 16,
) -> dict[str, object]:
    return {
        "mode": mode,
        "checkpoint": checkpoint,
        "prompt": prompt.strip(),
        "frames": max(16, min(160, frames)),
        "fps": max(8, min(30, fps)),
    }
