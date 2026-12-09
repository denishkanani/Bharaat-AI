from __future__ import annotations

import hashlib
import math


def compute_local_dense_embedding(text: str, dim: int = 128) -> list[float]:
    """Deterministic local embedding vector fallback when Sentence-Transformers/Ollama is offline."""
    vec = [0.0] * dim
    for token in text.lower().split():
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:2], "big") % dim
        sign = 1.0 if digest[2] % 2 == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [round(v / norm, 6) for v in vec]
