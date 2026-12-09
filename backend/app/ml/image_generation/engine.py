from __future__ import annotations


def build_comfyui_image_workflow(
    prompt: str,
    mode: str = "text-to-image",
    checkpoint: str = "flux1-schnell-fp8.safetensors",
    width: int = 1024,
    height: int = 1024,
    steps: int = 20,
) -> dict[str, object]:
    return {
        "mode": mode,
        "checkpoint": checkpoint,
        "prompt": prompt.strip(),
        "width": max(256, min(2048, width)),
        "height": max(256, min(2048, height)),
        "steps": max(4, min(60, steps)),
    }
