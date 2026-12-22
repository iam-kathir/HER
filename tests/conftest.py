"""Shared fixtures: a tiny deterministic configuration and synthetic portrait."""
import json
import sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from src.config import Config  # noqa: E402


@pytest.fixture
def tiny_cfg(tmp_path):
    data = json.loads((ROOT / "config" / "default.json").read_text(encoding="utf-8"))
    data["output"].update({
        "width": 120, "height": 214, "fps": 10, "duration_seconds": 2.0,
        "video_file": str(tmp_path / "test.mp4"),
        "preview_dir": str(tmp_path / "previews"),
        "preview_times": [0.2, 1.0],
    })
    data["particles"]["spacing"] = 4.0
    data["effects"]["kernel_size"] = 9
    scale = data["output"]["duration_seconds"] / 8.0
    data["timeline"] = {
        k: [round(v * scale, 5) for v in span] for k, span in data["timeline"].items()
    }
    data["timeline"]["fade_out"][1] = 2.0
    return Config(data, ROOT)


@pytest.fixture
def renderer(tiny_cfg, synthetic_portrait):
    from src.core.image_loader import load_source
    from src.core.motion import face_pivot, head_box
    from src.core.particles import generate_particles
    from src.core.segmentation import subject_mask
    from src.rendering.renderer import Renderer

    rgb, lum = load_source(synthetic_portrait, tiny_cfg.width, tiny_cfg.height)
    mask = subject_mask(rgb, tiny_cfg)
    face = head_box(mask, rgb)
    p = generate_particles(mask, lum, tiny_cfg, face, rgb=rgb)
    return Renderer(rgb, p, tiny_cfg, face_pivot(face))


@pytest.fixture
def synthetic_portrait(tmp_path):
    """Blue backdrop, dark hair, skin face and white shirt — no real person."""
    w, h = 240, 428
    img = Image.new("RGB", (w, h), (168, 205, 224))
    d = ImageDraw.Draw(img)
    d.ellipse((28, 190, 212, 428), fill=(240, 240, 238))       # shirt
    d.ellipse((72, 78, 168, 236), fill=(196, 143, 112))        # face
    d.ellipse((66, 50, 174, 140), fill=(38, 32, 30))           # hair
    d.ellipse((90, 138, 100, 148), fill=(30, 26, 25))          # eye
    d.ellipse((140, 138, 150, 148), fill=(30, 26, 25))         # eye
    path = tmp_path / "synthetic.png"
    img.save(path)
    return path
