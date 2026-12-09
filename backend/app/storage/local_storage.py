from __future__ import annotations

import re
from pathlib import Path

from app.core.config import DomainError, get_settings

SAFE_FILENAME_RE = re.compile(r"^[a-zA-Z0-9._-]{1,120}$")


class ConfinedFileStorage:
    """Path-confined local storage preventing directory traversal."""

    def __init__(self, root_dir: str | None = None) -> None:
        settings = get_settings()
        self.base_dir = Path(root_dir or settings.storage_root).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def resolve_safe(self, filename: str) -> Path:
        if not SAFE_FILENAME_RE.match(filename) or ".." in filename:
            raise DomainError("Invalid filename format.", status_code=400)
        resolved = (self.base_dir / filename).resolve()
        if not resolved.is_relative_to(self.base_dir):
            raise DomainError("Access outside storage boundary is forbidden.", status_code=403)
        return resolved

    def write_bytes(self, filename: str, data: bytes, max_bytes: int = 25 * 1024 * 1024) -> Path:
        if len(data) > max_bytes:
            raise DomainError("File exceeds maximum allowed size.", status_code=413)
        target = self.resolve_safe(filename)
        target.write_bytes(data)
        return target

    def read_bytes(self, filename: str) -> bytes:
        target = self.resolve_safe(filename)
        if not target.is_file():
            raise DomainError("File not found.", status_code=404)
        return target.read_bytes()
