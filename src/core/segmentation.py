"""Isolate the subject. Primary path: local u2netp via rembg; fallback: OpenCV."""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np

_SESSION = None


def _rembg_mask(rgb: np.ndarray):
    """Return a soft subject mask from rembg, or None if unavailable."""
    global _SESSION
    try:
        from PIL import Image
        from rembg import new_session, remove
    except ImportError:
        return None
    try:
        if _SESSION is None:
            _SESSION = new_session("u2netp")
        out = remove(Image.fromarray(rgb), session=_SESSION, only_mask=True, post_process_mask=True)
        return np.asarray(out.convert("L"), dtype=np.float32) / 255.0
    except Exception as exc:  # model missing/offline, onnxruntime failure …
        print(f"  rembg unavailable ({type(exc).__name__}: {exc}); using classical segmentation")
        return None


def _largest_component(mask: np.ndarray) -> np.ndarray:
    n, labels, stats, _ = cv2.connectedComponentsWithStats(mask.astype(np.uint8), 8)
    if n <= 1:
        return mask.astype(bool)
    largest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return labels == largest


def _colour_fallback(rgb: np.ndarray) -> np.ndarray:
    """Separate a near-uniform backdrop by Lab distance from the frame corners."""
    lab = cv2.cvtColor(rgb, cv2.COLOR_RGB2LAB).astype(np.float32)
    h, w = lab.shape[:2]
    k = max(4, min(h, w) // 10)
    corners = np.concatenate([lab[:k, :k].reshape(-1, 3), lab[:k, -k:].reshape(-1, 3)])
    bg = np.median(corners, axis=0)
    dist = np.linalg.norm(lab - bg, axis=2)
    _, thresh = cv2.threshold(np.clip(dist * 4, 0, 255).astype(np.uint8), 0, 255,
                              cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return _largest_component(thresh > 0)


def _grabcut(rgb: np.ndarray, cfg) -> np.ndarray:
    h, w = rgb.shape[:2]
    margin = int(round(float(cfg["segmentation"]["rect_margin"]) * min(h, w)))
    rect = (margin, margin, w - 2 * margin, h - 2 * margin)
    gc = np.full((h, w), cv2.GC_BGD, dtype=np.uint8)
    bgd = np.zeros((1, 65), np.float64)
    fgd = np.zeros((1, 65), np.float64)
    try:
        cv2.grabCut(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), gc, rect, bgd, fgd, 5,
                    cv2.GC_INIT_WITH_RECT)
        return np.isin(gc, (cv2.GC_FGD, cv2.GC_PR_FGD))
    except cv2.error:
        return np.zeros((h, w), dtype=bool)


def _include_accessories(rgb: np.ndarray, binary: np.ndarray, reach_px: int = 70) -> np.ndarray:
    """Add bright cream/white flowers that touch the silhouette but were cut off."""
    f = rgb.astype(np.float32) / 255.0
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    v = np.maximum(np.maximum(r, g), b)
    cream = (v > 0.55) & (b > 0.45) & (np.abs(r - g) < 0.06) & (r - b > 0.02) & (r - b < 0.25)
    reach = cv2.dilate(binary.astype(np.uint8),
                       cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach_px * 2 + 1,) * 2)).astype(bool)
    grown = binary | (cream & reach)
    grown = cv2.morphologyEx(grown.astype(np.uint8), cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    return _largest_component(grown.astype(bool))


def _coverage_ok(binary: np.ndarray, cfg) -> bool:
    seg = cfg["segmentation"]
    cov = float(binary.mean())
    return float(seg["min_coverage"]) <= cov <= float(seg["max_coverage"])


def subject_mask(rgb: np.ndarray, cfg) -> np.ndarray:
    """Return a soft float32 mask (0..1) of the person in the fitted image."""
    h, w = rgb.shape[:2]
    seg = cfg["segmentation"]
    method = str(seg.get("method", "auto"))
    binary: np.ndarray | None = None

    if method in ("auto", "rembg"):
        soft = _rembg_mask(rgb)
        if soft is not None:
            cand = _largest_component(soft > 0.5)
            if _coverage_ok(cand, cfg):
                binary = _include_accessories(rgb, cand)

    if binary is None and method in ("auto", "classical"):
        cand = _largest_component(_grabcut(rgb, cfg))
        if not _coverage_ok(cand, cfg):
            cand = _colour_fallback(rgb)
        binary = cand

    if binary is None:
        binary = np.zeros((h, w), dtype=bool)

    erode = int(seg["erode_pixels"])
    if erode > 0:
        kernel = np.ones((3, 3), np.uint8)
        cleaned = cv2.erode(binary.astype(np.uint8), kernel, iterations=erode)
        cleaned = cv2.morphologyEx(cleaned, cv2.MORPH_CLOSE, kernel)
        binary = cleaned.astype(bool)

    soft = binary.astype(np.float32)
    feather = int(seg["feather_pixels"])
    if feather > 0:
        soft = cv2.GaussianBlur(soft, (0, 0), feather)
    return np.clip(soft, 0.0, 1.0)
