from __future__ import annotations

SUPPORTED_VISION_TASKS = (
    "understand",
    "object_recognition",
    "ocr",
    "classification",
    "captioning",
    "vqa",
    "multi_image_comparison",
)


def build_vision_payload(task: str, image_b64_list: list[str], question: str = "") -> dict[str, object]:
    normalized = task if task in SUPPORTED_VISION_TASKS else "understand"
    return {
        "task": normalized,
        "images": image_b64_list[:6],
        "question": question.strip(),
        "recommended_models": ["qwen2.5-vl:7b", "llama3.2-vision:11b", "gemma3:12b"],
    }
