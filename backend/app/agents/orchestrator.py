from __future__ import annotations

HIGH_RISK_TOOLS = {"web_research", "file_write", "file_delete"}


def requires_human_approval(tool_name: str, policy: dict[str, bool]) -> bool:
    if tool_name == "web_research":
        return bool(policy.get("require_approval_for_external_web", True))
    if tool_name == "file_write":
        return bool(policy.get("require_approval_for_file_writes", True))
    if tool_name == "file_delete":
        return bool(policy.get("require_approval_for_destructive_delete", True))
    return False
