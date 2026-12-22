"""Generate the regular-but-organic grid of LED particles."""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass
class Particles:
    x: np.ndarray
    y: np.ndarray
    radius: np.ndarray
    intensity: np.ndarray
    phase: np.ndarray
    hair: np.ndarray           # 0..1 weight, used for hair sway and extra shimmer
    hair_top: float
    hair_bottom: float

    def __len__(self) -> int:
        return int(self.x.size)


def _bilinear(field: np.ndarray, x: np.ndarray, y: np.ndarray) -> np.ndarray:
    # remap treats 1-D coordinates as one row; callers flatten when needed.
    return cv2.remap(field, x.astype(np.float32), y.astype(np.float32),
                     cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)


def _hair_weight(l: np.ndarray, r: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Dark, cool-toned (blue-black) pixels read as hair; warm yellow/skin do not."""
    darkness = np.clip((0.36 - l) / 0.16, 0.0, 1.0)
    cool = np.clip((b - r + 0.05) / 0.08, 0.0, 1.0)
    return (darkness * cool).astype(np.float32)


def generate_particles(mask: np.ndarray, lum: np.ndarray, cfg,
                       face_box: tuple[int, int, int, int] | None = None,
                       rgb: np.ndarray | None = None) -> Particles:
    """Sample a jittered grid inside the subject; brightness follows the photo."""
    h, w = lum.shape
    pc = cfg["particles"]
    spacing = float(pc["spacing"])
    jitter = float(pc["jitter"])
    rng = np.random.default_rng(int(pc["seed"]))

    xs = np.arange(spacing * 0.5, w, spacing, dtype=np.float32)
    ys = np.arange(spacing * 0.5, h, spacing, dtype=np.float32)
    gx, gy = np.meshgrid(xs, ys)
    gx = (gx + (rng.random(gx.shape) - 0.5) * spacing * jitter).astype(np.float32)
    gy = (gy + (rng.random(gy.shape) - 0.5) * spacing * jitter).astype(np.float32)

    m = _bilinear(mask, gx, gy)
    keep = m > 0.45
    x, y, m = gx[keep], gy[keep], m[keep]
    if x.size == 0:
        raise RuntimeError("No particles were generated — check the source image and mask")

    l = np.clip(_bilinear(lum, x, y).ravel(), 0.0, 1.0)
    floor = float(pc["intensity_floor"])
    gamma = float(pc["intensity_gamma"])
    if bool(pc.get("auto_levels", True)):
        # Spread the subject's own tonal range (dark photos) across the dots.
        lo, hi = np.percentile(l, [3.0, 97.0])
        l = np.clip((l - lo) / max(float(hi - lo), 1e-3), 0.0, 1.0)
    intensity = (floor + (1.0 - floor) * np.power(l, gamma)) * m

    rmin, rmax = float(pc["min_radius"]), float(pc["max_radius"])
    radius = rmin + (rmax - rmin) * (0.3 + 0.7 * l)
    phase = rng.random(x.size).astype(np.float32) * np.float32(2 * np.pi)

    if rgb is not None:
        rf = rgb[..., 0].astype(np.float32) / 255.0
        bf = rgb[..., 2].astype(np.float32) / 255.0
        r_s = _bilinear(rf, x, y).ravel()
        b_s = _bilinear(bf, x, y).ravel()
        hair_w = _hair_weight(l, r_s, b_s) * m
    elif face_box is not None:
        fx, fy, fw, fh = face_box
        hair_w = ((y < fy + 0.28 * fh) & (m > 0.6)).astype(np.float32) * 0.8
    else:
        hair_w = np.zeros(x.size, dtype=np.float32)

    strong = hair_w > 0.5
    if strong.any():
        hair_top, hair_bottom = float(y[strong].min()), float(y[strong].max())
    else:
        hair_top, hair_bottom = float(y.min()), float(y.max())

    return Particles(x, y, radius, intensity, phase, hair_w, hair_top, hair_bottom)
