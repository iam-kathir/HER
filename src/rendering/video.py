"""Stream rendered frames to FFmpeg for a clean H.264 MP4 export."""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from ..config import Config
from .renderer import Renderer


def find_ffmpeg() -> str:
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    raise FileNotFoundError("ffmpeg not found on PATH — install it or add it to PATH")


def export_video(renderer: Renderer, cfg: Config, out_path: str | Path | None = None,
                 progress_every: int = 30) -> Path:
    out = cfg.resolve(out_path) if out_path is not None else cfg.resolve(cfg["output"]["video_file"])
    out.parent.mkdir(parents=True, exist_ok=True)
    w, h, fps = cfg.width, cfg.height, cfg.fps
    quality = cfg["quality"]

    cmd = [
        find_ffmpeg(), "-y", "-loglevel", "error",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}", "-r", str(fps),
        "-i", "-", "-an",
        "-c:v", "libx264", "-preset", str(quality["ffmpeg_preset"]),
        "-crf", str(quality["ffmpeg_crf"]), "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", str(out),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    assert proc.stdin is not None
    try:
        for i in range(cfg.frame_count):
            frame = renderer.render(i / fps)
            proc.stdin.write(frame.tobytes())
            if progress_every and (i + 1) % progress_every == 0:
                print(f"  rendered {i + 1}/{cfg.frame_count} frames", flush=True)
        proc.stdin.close()
    except BaseException as exc:
        # ffmpeg usually exited first (bad path, locked file, encoder error):
        # surface its stderr instead of a bare BrokenPipe/OSError.
        try:
            proc.stdin.close()
        except OSError:
            pass
        stderr = proc.stderr.read().decode("utf-8", "replace") if proc.stderr else ""
        proc.kill()
        proc.wait()
        raise RuntimeError(f"ffmpeg stopped while writing frames ({exc}): {stderr[-2000:]}") from exc
    stderr = proc.stderr.read().decode("utf-8", "replace") if proc.stderr else ""
    rc = proc.wait()
    if rc != 0:
        raise RuntimeError(f"ffmpeg failed (code {rc}): {stderr[-2000:]}")
    return out
