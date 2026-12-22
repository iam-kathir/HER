"""Configuration loading and validation (stdlib JSON, no extra dependency)."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent


class Config:
    def __init__(self, data: dict[str, Any], root: Path = PROJECT_ROOT):
        self.data = data
        self.root = Path(root)

    def __getitem__(self, key: str) -> Any:
        return self.data[key]

    def get(self, key: str, default: Any = None) -> Any:
        return self.data.get(key, default)

    def resolve(self, value: str | Path) -> Path:
        """Resolve a path relative to the project root when not absolute."""
        p = Path(value)
        return p if p.is_absolute() else self.root / p

    def path(self, key: str) -> Path:
        """Resolve a configured path relative to the project root."""
        return self.resolve(self.data[key])

    @property
    def width(self) -> int:
        return int(self["output"]["width"])

    @property
    def height(self) -> int:
        return int(self["output"]["height"])

    @property
    def fps(self) -> int:
        return int(self["output"]["fps"])

    @property
    def duration(self) -> float:
        return float(self["output"]["duration_seconds"])

    @property
    def frame_count(self) -> int:
        return max(1, int(round(self.fps * self.duration)))


def load_config(path: str | Path | None = None) -> Config:
    cfg_path = Path(path) if path is not None else PROJECT_ROOT / "config" / "default.json"
    if not cfg_path.is_file():
        raise FileNotFoundError(f"Config file not found: {cfg_path}")
    with cfg_path.open("r", encoding="utf-8-sig") as fh:
        data = json.load(fh)
    validate(data)
    return Config(data)


def validate(data: dict[str, Any]) -> None:
    """Fail early with a clear message rather than deep inside rendering."""
    for section in ("output", "particles", "timeline", "effects", "motion", "segmentation"):
        if section not in data:
            raise ValueError(f"Missing config section: {section}")
    out = data["output"]
    if int(out["width"]) < 64 or int(out["height"]) < 64:
        raise ValueError("output width/height must be >= 64")
    if int(out["fps"]) <= 0 or float(out["duration_seconds"]) <= 0:
        raise ValueError("fps and duration_seconds must be positive")
    if float(data["particles"]["spacing"]) <= 1:
        raise ValueError("particles.spacing must be > 1")
    if not (0 <= float(data["effects"]["glow_strength"]) < 2):
        raise ValueError("effects.glow_strength must be in [0, 2)")

    duration = float(out["duration_seconds"])
    stages = data["timeline"]
    cursor = 0.0
    for name in ("fade_in", "photo_hold", "assemble", "living", "return", "fade_out"):
        start, end = map(float, stages[name])
        if abs(start - cursor) > 1e-6 or end <= start:
            raise ValueError(f"Timeline stage {name} must run from {cursor:.3f} to a later time")
        cursor = end
    if abs(cursor - duration) > 1e-6:
        raise ValueError(f"Timeline ends at {cursor:.3f}, expected {duration:.3f}")
