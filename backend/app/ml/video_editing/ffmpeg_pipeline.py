from __future__ import annotations

import subprocess
from pathlib import Path


def trim_video_ffmpeg(input_path: Path, output_path: Path, start_sec: float, duration_sec: float) -> bool:
    """Trim video safely via FFmpeg argument array (never shell=True)."""
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-ss",
            f"{max(0.0, start_sec):.2f}",
            "-i",
            str(input_path),
            "-t",
            f"{max(0.2, duration_sec):.2f}",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            str(output_path),
        ],
        capture_output=True,
        check=False,
    )
    return proc.returncode == 0
