"""Antialiased sub-pixel LED dot rendering with additive glow."""
from __future__ import annotations

import cv2
import numpy as np

from ..core.timeline import Timeline
from ..effects.glow import add_glow


class Renderer:
    def __init__(self, photo_rgb: np.ndarray, particles, cfg, pivot):
        self.cfg = cfg
        self.w = cfg.width
        self.h = cfg.height
        self.photo = np.asarray(photo_rgb, dtype=np.float32) / 255.0
        self.particles = particles
        self.pivot = pivot
        self.timeline = Timeline(cfg)

        self.kernels = self._build_kernels()
        r_min, r_max = float(particles.radius.min()), float(particles.radius.max())
        span = max(r_max - r_min, 1e-6)
        self.buckets = np.minimum(
            ((particles.radius - r_min) / span * (len(self.kernels) - 1)).astype(np.int32),
            len(self.kernels) - 1,
        )
        self.starts = self._scatter_starts()

    def _build_kernels(self) -> list[np.ndarray]:
        fx = self.cfg["effects"]
        size = int(fx["kernel_size"]) | 1
        n = int(fx["radius_buckets"])
        r_min, r_max = float(self.particles.radius.min()), float(self.particles.radius.max())
        half = size // 2
        yy, xx = np.mgrid[-half:half + 1, -half:half + 1].astype(np.float32)
        dist = np.sqrt(xx * xx + yy * yy)
        kernels = []
        for i in range(n):
            radius = r_min + (r_max - r_min) * i / max(1, n - 1)
            k = np.clip(radius + 0.55 - dist, 0.0, 1.0) ** 0.8
            kernels.append(k.astype(np.float32))
        return kernels

    def _scatter_starts(self) -> tuple[np.ndarray, np.ndarray]:
        """Deterministic outward burst used only during the assembly stage."""
        p = self.particles
        angle = p.phase.astype(np.float64)
        spread = 90.0 + 260.0 * (0.5 + 0.5 * np.sin(angle * 2.3))
        cx, cy = self.w / 2, self.h / 2
        sx = np.clip(cx + spread * np.cos(angle), 2, self.w - 3)
        sy = np.clip(cy + spread * np.sin(angle), 2, self.h - 3)
        return sx.astype(np.float32), sy.astype(np.float32)

    def _splat(self, x: np.ndarray, y: np.ndarray, intensity: np.ndarray) -> np.ndarray:
        acc = np.zeros((self.h, self.w), dtype=np.float32)
        flat = acc.ravel()
        for b, kernel in enumerate(self.kernels):
            sel = self.buckets == b
            if not np.any(sel):
                continue
            half = kernel.shape[0] // 2
            # Clamp centres so a dot at the canvas edge never writes out of bounds.
            cx = np.clip(x[sel], half, self.w - 1 - half)
            cy = np.clip(y[sel], half, self.h - 1 - half)
            bx, by = np.floor(cx).astype(np.int32), np.floor(cy).astype(np.int32)
            fx, fy = cx - bx, cy - by
            val = intensity[sel] * float(self.cfg["effects"]["dot_strength"])
            base = by * self.w + bx
            for ky in range(kernel.shape[0]):
                for kx in range(kernel.shape[0]):
                    weight = kernel[ky, kx]
                    if weight <= 0:
                        continue
                    idx = base + (ky - half) * self.w + (kx - half)
                    np.add.at(flat, idx, val * weight)
        return acc

    def render(self, seconds: float) -> np.ndarray:
        """Render one frame at absolute time `seconds` as uint8 RGB."""
        wm = self.timeline.at(seconds)
        dots = np.zeros((self.h, self.w), dtype=np.float32)
        if wm["particle_alpha"] > 0.001:
            from ..core.motion import move, shimmer

            p = self.particles
            mx, my = move(p, wm["u"], self.cfg, self.pivot)
            progress = wm["assemble"]
            # Per-particle stagger: a few dots lead, the rest follow smoothly.
            stagger = 0.22 * (p.phase / (2 * np.pi))
            local = np.clip((progress - stagger) / (1.0 - 0.22), 0.0, 1.0)
            local = local * local * (3 - 2 * local)
            sx, sy = self.starts
            x = sx + (mx - sx) * local
            y = sy + (my - sy) * local
            intensity = shimmer(p, wm["u"], self.cfg) * local
            dots = self._splat(x, y, intensity)
            dots = add_glow(dots, self.cfg) * wm["particle_alpha"]

        frame = self.photo * wm["photo_alpha"] + dots[..., None]
        return (np.clip(frame, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)

    def render_normalized(self, u: float) -> np.ndarray:
        return self.render(u * self.cfg.duration)
