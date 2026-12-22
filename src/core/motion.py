"""Subtle 2.5D motion: a periodic, head-centred warp plus a travelling hair wave.

A single photograph contains no unseen sides of the head. These functions only
deform the existing 2D positions by a few pixels; they never invent a new view.
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np


def head_box(mask: np.ndarray, rgb: np.ndarray) -> tuple[int, int, int, int]:
    """Locate the head for the motion pivot: Haar first, silhouette fallback."""
    cascade_path = Path(cv2.data.haarcascades) / "haarcascade_frontalface_default.xml"
    if cascade_path.is_file():
        cascade = cv2.CascadeClassifier(str(cascade_path))
        gray = cv2.equalizeHist(cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY))
        faces = cascade.detectMultiScale(gray, scaleFactor=1.08, minNeighbors=5,
                                         minSize=(max(30, rgb.shape[1] // 12),) * 2)
        if len(faces):
            x, y, w, h = max(faces, key=lambda f: f[2] * f[3])
            return (int(x), int(y), int(w), int(h))

    ys, xs = np.nonzero(mask > 0.5)
    if ys.size:
        top, bottom = int(ys.min()), int(ys.max())
        band = ys < top + 0.35 * (bottom - top)
        x0, x1 = int(xs[band].min()), int(xs[band].max())
        y1 = int(top + 0.35 * (bottom - top))
        return (x0, top, x1 - x0, y1 - top)
    h, w = mask.shape[:2]
    return (int(w * 0.29), int(h * 0.12), int(w * 0.42), int(h * 0.25))


def face_pivot(box: tuple[int, int, int, int]) -> tuple[float, float, float]:
    x, y, w, h = box
    return x + w / 2, y + h / 2, float(max(w, h))


def move(particles, u: float, cfg, pivot: tuple[float, float, float]):
    """Return deformed (x, y) for loop phase u in [0, 1]. Perfectly periodic."""
    m = cfg["motion"]
    if not bool(m["enabled"]):
        return particles.x, particles.y

    cx, cy, span = pivot
    phase = 2 * np.pi * int(m["cycles_per_loop"]) * u
    dx0 = particles.x - cx
    dy0 = particles.y - cy
    dist = np.sqrt(dx0 * dx0 + dy0 * dy0)
    reach = max(span * 2.4, 1.0)
    influence = 0.18 + 0.82 * np.exp(-(dist / reach) ** 2)

    yaw = float(m["yaw_px"]) * np.sin(phase) * influence
    bob = float(m["bob_px"]) * np.sin(phase + 0.6) * influence
    angle = np.deg2rad(float(m["roll_degrees"])) * np.sin(phase + 0.3) * influence
    x = particles.x + yaw + (-dy0 * np.sin(angle))
    y = particles.y + bob + (dx0 * np.sin(angle))

    # Travelling wave down the hair: pinned at the crown, freer toward the ends.
    hw = particles.hair.astype(np.float32)
    top, bottom = float(particles.hair_top), float(particles.hair_bottom)
    wavelength = max(float(m.get("hair_wavelength_px", 260.0)), 10.0)
    depth = np.clip((particles.y - top) / max(bottom - top, 1.0), 0.0, 1.0)
    hair_phase = phase * int(m["hair_cycles"]) + (particles.y - top) * (2 * np.pi / wavelength)
    amp = float(m["hair_amplitude_px"]) * hw * (0.2 + 0.8 * depth)
    x = x + amp * np.sin(hair_phase)
    y = y + 0.3 * amp * np.cos(hair_phase)
    return x.astype(np.float32), y.astype(np.float32)


def shimmer(particles, u: float, cfg) -> np.ndarray:
    """Small periodic brightness breathing; hair shimmers slightly more."""
    m = cfg["motion"]
    amp = float(m["shimmer_amplitude"])
    if amp <= 0:
        return particles.intensity
    phase = 2 * np.pi * int(m["shimmer_cycles"]) * u + particles.phase
    weight = 1.0 + 0.6 * particles.hair.astype(np.float32)
    return np.clip(particles.intensity * (1.0 + amp * weight * np.sin(phase)), 0.0, 1.0)
