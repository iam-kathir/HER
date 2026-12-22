import shutil
import subprocess

import numpy as np

from src.core.image_loader import load_source
from src.core.segmentation import subject_mask


def test_segmentation_and_export(tiny_cfg, synthetic_portrait, renderer):
    rgb, _ = load_source(synthetic_portrait, tiny_cfg.width, tiny_cfg.height)
    mask = subject_mask(rgb, tiny_cfg)
    assert mask.shape == (tiny_cfg.height, tiny_cfg.width)
    assert mask.dtype == np.float32
    assert 0.03 < mask.mean() < 0.9
    h, w = mask.shape
    assert mask[h // 2, w // 2] > mask[2, 2]

    if shutil.which("ffmpeg") is None:
        return
    from src.rendering.video import export_video

    out = export_video(renderer, tiny_cfg, progress_every=0)
    assert out.is_file() and out.stat().st_size > 1000
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(out)],
        capture_output=True, text=True, check=True,
    )
    assert abs(float(probe.stdout.strip()) - tiny_cfg.duration) < 0.2
