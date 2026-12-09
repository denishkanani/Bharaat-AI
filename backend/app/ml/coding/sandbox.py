from __future__ import annotations

import subprocess
import sys


def execute_python_sandbox(code: str, timeout_seconds: float = 5.0) -> dict[str, str | int | bool]:
    """Run Python snippet inside an isolated subprocess without shell interpolation."""
    proc = subprocess.run(
        [sys.executable, "-I", "-c", code],
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
        check=False,
    )
    return {
        "ok": proc.returncode == 0,
        "exit_code": proc.returncode,
        "stdout": proc.stdout[:16000],
        "stderr": proc.stderr[:8000],
    }
