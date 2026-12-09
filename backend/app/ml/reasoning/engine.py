from __future__ import annotations

import re

THINK_BLOCK_RE = re.compile(r"<think>[\s\S]*?(?:</think>|$)", re.IGNORECASE)


def redact_private_chain_of_thought(raw_text: str) -> tuple[str, int]:
    """Strip private <think> reasoning scratchpads while returning concise conclusions."""
    matches = THINK_BLOCK_RE.findall(raw_text)
    cleaned = THINK_BLOCK_RE.sub("", raw_text).strip()
    return cleaned, len(matches)
