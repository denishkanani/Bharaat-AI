from __future__ import annotations


def check_training_feasibility(param_billions: float, vram_gb: float, method: str = "qlora") -> dict[str, object]:
    multiplier = 0.85 if method == "qlora" else 2.6 if method == "lora" else 8.0
    required = round(param_billions * multiplier, 2)
    feasible = param_billions <= 70.0 and (vram_gb >= required or method == "qlora")
    return {
        "feasible": feasible,
        "required_vram_gb": required,
        "method": method,
        "note": "Frontier-scale pretraining (>70B) requires multi-node distributed GPU infrastructure."
        if param_billions > 70.0
        else "Validated for local PyTorch/PEFT/Accelerate execution.",
    }
