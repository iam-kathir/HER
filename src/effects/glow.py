"""Delicate bloom. Uses OpenCV CUDA when compiled in, otherwise plain CPU."""
from __future__ import annotations

import cv2
import numpy as np

_CUDA_READY: bool | None = None


def _cuda_available() -> bool:
    global _CUDA_READY
    if _CUDA_READY is None:
        try:
            _CUDA_READY = bool(hasattr(cv2, "cuda")) and cv2.cuda.getCudaEnabledDeviceCount() > 0
        except (cv2.error, AttributeError):
            _CUDA_READY = False
    return _CUDA_READY


def add_glow(layer: np.ndarray, cfg) -> np.ndarray:
    """Return layer + a restrained blurred copy, clipped to [0, 1]."""
    fx = cfg["effects"]
    sigma = float(fx["glow_sigma"])
    if sigma <= 0:
        return np.clip(layer, 0.0, 1.0)

    blurred = None
    if bool(fx.get("use_cuda_if_available", True)) and _cuda_available():
        try:
            gpu = cv2.cuda_GpuMat()
            gpu.upload(layer)
            filt = cv2.cuda.createGaussianFilter(gpu.type(), gpu.type(), (0, 0), sigma)
            blurred = filt.apply(gpu).download()
        except cv2.error:
            blurred = None
    if blurred is None:
        blurred = cv2.GaussianBlur(layer, (0, 0), sigmaX=sigma)

    return np.clip(layer + float(fx["glow_strength"]) * blurred, 0.0, 1.0)
