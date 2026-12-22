import copy
import json

import pytest

from src.config import PROJECT_ROOT, load_config, validate


def test_default_config_loads():
    cfg = load_config()
    assert cfg.frame_count == 240
    assert (cfg.width, cfg.height, cfg.fps) == (1080, 1920, 30)
    assert cfg.path("source_image").is_file()


def test_path_resolution():
    cfg = load_config()
    assert cfg.path("source_image") == PROJECT_ROOT / "assets" / "source" / "HER.jpeg"


def test_invalid_timeline_rejected():
    data = json.loads((PROJECT_ROOT / "config" / "default.json").read_text(encoding="utf-8"))
    bad = copy.deepcopy(data)
    bad["timeline"]["assemble"][1] = 2.5  # no longer contiguous with 'living'
    with pytest.raises(ValueError, match="Timeline stage"):
        validate(bad)
