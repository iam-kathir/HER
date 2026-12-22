"""Load and fit the source photograph to the output canvas."""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps


def load_source(path: str | Path, width: int, height: int, fit: str = "contain",
                contrast: float = 0.0, contrast_tiles: int = 8) -> tuple[np.ndarray, np.ndarray]:
    """Return (rgb, luminance) fitted to (height, width).

    EXIF orientation is respected. ``fit='contain'`` letterboxes the whole
    photograph on black (preserves composition, ideal for square sources);
    ``fit='cover'`` centre-crops to fill the canvas.
    """
    p = Path(path)
    if not p.is_file():
        raise FileNotFoundError(f"Source photograph not found: {p}")
    with Image.open(p) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        src = np.asarray(im)

    sh, sw = src.shape[:2]
    if fit == "cover":
        scale = max(width / sw, height / sh)
        nw, nh = int(round(sw * scale)), int(round(sh * scale))
        interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC
        resized = cv2.resize(src, (nw, nh), interpolation=interp)
        x0 = (nw - width) // 2
        y0 = int((nh - height) * 0.42)  # keep a little more of the head than the chest
        x0 = max(0, min(x0, nw - width))
        y0 = max(0, min(y0, nh - height))
        rgb = resized[y0:y0 + height, x0:x0 + width].copy()
    else:
        scale = min(width / sw, height / sh)
        nw, nh = max(1, int(round(sw * scale))), max(1, int(round(sh * scale)))
        interp = cv2.INTER_AREA if scale < 1 else cv2.INTER_LANCZOS4
        resized = cv2.resize(src, (nw, nh), interpolation=interp)
        rgb = np.zeros((height, width, 3), dtype=np.uint8)
        x0, y0 = (width - nw) // 2, (height - nh) // 2
        rgb[y0:y0 + nh, x0:x0 + nw] = resized

    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    if contrast > 0:
        # Local contrast brings out hair strands and face detail in dark photos.
        clahe = cv2.createCLAHE(clipLimit=float(contrast),
                                tileGridSize=(int(contrast_tiles),) * 2)
        gray = clahe.apply(gray)
    lum = gray.astype(np.float32) / 255.0
    return rgb, lum
