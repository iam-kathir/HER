"""Build HER's private portrait blueprint from the source photograph.

Runs locally (Python + V1 segmentation). Writes only derived numeric fields to
the web app: never the photograph or any colour pixels. The browser loads
manifest.json + fields.bin; HER.jpeg stays outside the web root.

Usage (from project root):
    .venv\\Scripts\\python.exe tools\\build_blueprint.py
    .venv\\Scripts\\python.exe tools\\build_blueprint.py --debug-dir output\\v2\\blueprint_debug
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageOps

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.config import load_config  # noqa: E402
from src.core.particles import _hair_weight  # noqa: E402
from src.core.segmentation import _largest_component, _rembg_mask, subject_mask  # noqa: E402

BLUEPRINT_VERSION = "2.0"
BUILDER_VERSION = "2.0.0"
CHANNELS = ["luminance", "mask", "hair", "accessory", "region"]
REGIONS = {0: "background", 1: "hair", 2: "skin", 3: "clothing", 4: "accessory", 5: "other"}


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _debug_rgb(rgb: np.ndarray, mask: np.ndarray, accessory: np.ndarray, hair_w: np.ndarray) -> np.ndarray:
    f = rgb.astype(np.float32) / 255.0
    out = f * 0.45
    m = mask > 0.45
    out[m] = out[m] * 0.55 + np.array([0.10, 0.45, 0.16], np.float32) * 0.45
    h = (hair_w > 0.5) & ~accessory
    out[h] = out[h] * 0.35 + np.array([0.20, 0.35, 0.95], np.float32) * 0.65
    out[accessory] = out[accessory] * 0.25 + np.array([1.0, 0.35, 0.08], np.float32) * 0.75
    edge = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8)).astype(bool)
    out[edge] = np.array([0.25, 0.9, 1.0], np.float32)
    return (np.clip(out, 0, 1) * 255).astype(np.uint8)


def build(source: Path, out_dir: Path, cfg_path: Path | None, field_scale: int, seed: int,
          debug_dir: Path | None) -> dict:
    if field_scale < 1:
        raise ValueError("field_scale must be >= 1")
    cfg = load_config(cfg_path)
    source_bytes = source.read_bytes()
    source_sha = _sha256_bytes(source_bytes)
    with Image.open(source) as im:
        im = ImageOps.exif_transpose(im).convert("RGB")
        rgb = np.asarray(im).copy()
    sh, sw = rgb.shape[:2]
    aspect = sw / sh
    seg_cfg = cfg["segmentation"]
    pc = cfg["particles"]

    # --- Luminance (CLAHE, same as V1) -------------------------------------
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    contrast = float(pc.get("local_contrast", 0.0))
    tiles = int(pc.get("local_contrast_tiles", 8))
    if contrast > 0:
        clahe = cv2.createCLAHE(clipLimit=contrast, tileGridSize=(tiles, tiles))
        gray = clahe.apply(gray)
    lum = gray.astype(np.float32) / 255.0

    # --- Subject mask: raw rembg (clean edge) with classical fallback ------
    raw = _rembg_mask(rgb)
    used_method = "rembg-u2netp"
    if raw is not None:
        binary = _largest_component(raw > float(seg_cfg.get("min_mask", 0.5) if False else 0.5))
    else:
        used_method = "classical"
        binary = _largest_component(subject_mask(rgb, cfg) > 0.45)

    # Flowers: cream/white, low-saturation clusters that are already inside the
    # subject mask (raw rembg covers them). Keep the largest closed cluster and
    # add any cream components hugging the silhouette so no petals are lost.
    f = rgb.astype(np.float32) / 255.0
    r, g, b = f[..., 0], f[..., 1], f[..., 2]
    v = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    sat = (v - mn) / np.maximum(v, 1e-6)
    cream = ((v > 0.50) & (b > 0.32) & (np.abs(r - g) < 0.075) &
             ((r - b) > 0.0) & ((r - b) < 0.24) & (sat < 0.42))
    inside = cream & binary
    closed = cv2.morphologyEx(inside.astype(np.uint8), cv2.MORPH_CLOSE,
                              cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(closed, 8)
    accessory = np.zeros_like(binary)
    if n > 1:
        best = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        if int(stats[best, cv2.CC_STAT_AREA]) >= 200:
            accessory = (labels == best)
            accessory = cv2.dilate(accessory.astype(np.uint8),
                                   cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3))).astype(bool) & binary
            accessory = cv2.morphologyEx(accessory.astype(np.uint8), cv2.MORPH_CLOSE,
                                         cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))).astype(bool)
    # Recover detached petal cream pixels within a tiny reach (8 px) of the silhouette.
    reach = 8
    near = cv2.dilate(binary.astype(np.uint8),
                      cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * reach + 1,) * 2)).astype(bool)
    extra = cream & near & ~binary
    ne, le, se, _ = cv2.connectedComponentsWithStats(extra.astype(np.uint8), 8)
    for i in range(1, ne):
        if int(se[i, cv2.CC_STAT_AREA]) >= 60:
            accessory |= (le == i)
    binary_eroded = cv2.erode(binary.astype(np.uint8),
                              np.ones((3, 3), np.uint8), iterations=int(seg_cfg["erode_pixels"])).astype(bool)
    binary = binary_eroded | accessory
    soft = cv2.GaussianBlur(binary.astype(np.float32), (0, 0), float(seg_cfg["feather_pixels"]))
    soft = np.clip(soft, 0.0, 1.0)

    # Hair weight: dark + cool-tone pixels, never on the flowers.
    hair_w = _hair_weight(lum, r, b) * binary.astype(np.float32) * (~accessory)

    # --- Downsample to fields ----------------------------------------------
    fh, fw = int(np.ceil(sh / field_scale)), int(np.ceil(sw / field_scale))

    def down(field: np.ndarray, nearest: bool = False) -> np.ndarray:
        arr = field.astype(np.float32)
        interp = cv2.INTER_NEAREST if nearest else cv2.INTER_AREA
        return cv2.resize(arr, (fw, fh), interpolation=interp)

    lum_f = down(lum)
    mask_f = down(soft)
    hair_f = down(hair_w)
    acc_f = down(accessory.astype(np.float32))
    rgb_f = cv2.resize(rgb, (fw, fh), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    rf, gf, bf = rgb_f[..., 0], rgb_f[..., 1], rgb_f[..., 2]
    vf = np.maximum(np.maximum(rf, gf), bf)
    mnf = np.minimum(np.minimum(rf, gf), bf)
    satf = (vf - mnf) / np.maximum(vf, 1e-6)

    # Region labels (used for formation order, hair motion and accessory stability).
    hsv_f = cv2.cvtColor(cv2.resize(rgb, (fw, fh), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2HSV).astype(np.float32)
    hue_deg = hsv_f[..., 0] * 2.0
    sat_h = hsv_f[..., 1] / 255.0
    vf = hsv_f[..., 2] / 255.0
    yy, xx = np.mgrid[0:fh, 0:fw].astype(np.float32)
    xn, yn = (xx + 0.5) / fw, (yy + 0.5) / fh

    region = np.zeros((fh, fw), dtype=np.uint8)
    in_mask = mask_f > 0.25
    is_acc = (acc_f > 0.30) & in_mask
    cool_hair = hair_f >= 0.22
    # Face profile, ear and neck: warm pixels in the face/neck zone (wins over
    # the clothing colour rule, which would otherwise grab the dark warm cheek).
    warm_skin = (rf > gf) & ((rf - bf) > 0.08) & (vf > 0.14) & (sat_h < 0.86)
    face_zone = (yn > 0.16) & (yn < 0.55) & (xn > 0.36) & (xn < 0.56)
    is_skin = warm_skin & face_zone & in_mask & ~is_acc & ~cool_hair
    # Yellow-orange kurta: high-saturation warm hues, plus the lower-left body
    # area when it is not dark hair falling over the shoulder.
    cloth_col = (sat_h > 0.58) & (hue_deg > 8) & (hue_deg < 55) & (vf > 0.30)
    cloth_geo = (yn > 0.52) & (xn < 0.56) & (hair_f < 0.30)
    is_cloth = (cloth_col | cloth_geo) & in_mask & ~is_acc & ~cool_hair & ~is_skin
    # Hair = cool dark strands + the remaining head/bun/right-side hair mass
    # (catches warm highlights and lighter strands that colour-only rules miss).
    hair_zone = ((yn < 0.54) | (xn > 0.56)) & in_mask
    is_hair = (cool_hair | hair_zone) & in_mask & ~is_acc & ~is_cloth & ~is_skin
    is_other = in_mask & ~(is_acc | is_hair | is_cloth | is_skin)
    region[in_mask] = 5
    region[is_other] = 5
    region[is_skin] = 2
    region[is_cloth] = 3
    region[is_hair] = 1
    region[is_acc] = 4

    # --- Quantise channels --------------------------------------------------
    L8 = np.clip(np.round(lum_f * 255.0), 0, 255).astype(np.uint8)
    M8 = np.clip(np.round(mask_f * 255.0), 0, 255).astype(np.uint8)
    H8 = np.clip(np.round(hair_f * 255.0), 0, 255).astype(np.uint8)
    A8 = np.clip(np.round(np.where(in_mask, acc_f, 0.0) * 255.0), 0, 255).astype(np.uint8)
    planes = [L8, M8, H8, A8, region]
    blob = b"".join(p.tobytes() for p in planes)

    # --- Metadata -----------------------------------------------------------
    ys, xs = np.nonzero((mask_f > 0.45) & (hair_f > 0.5))
    if ys.size:
        hair_top, hair_bottom = float(ys.min()) / fh, float(ys.max() + 1) / fh
    else:
        hair_top, hair_bottom = 0.0, 1.0
    ays, axs = np.nonzero(acc_f > 0.45)
    if ays.size:
        acc_bbox = [float(axs.min()) / fw, float(ays.min()) / fh,
                    float(axs.max() + 1) / fw, float(ays.max() + 1) / fh]
        acc_centroid = [float(axs.mean() + 0.5) / fw, float(ays.mean() + 0.5) / fh]
    else:
        acc_bbox, acc_centroid = [0, 0, 0, 0], [0, 0]
    mys, mxs = np.nonzero(mask_f > 0.45)
    top_y, bottom_y = float(mys.min()), float(mys.max())
    band = mys < top_y + 0.35 * (bottom_y - top_y)
    head_x0, head_x1 = float(mxs[band].min()), float(mxs[band].max())
    head_y0, head_y1 = float(mys[band].min()), float(mys[band].max())
    head_pivot = {
        "x": (head_x0 + head_x1 + 1) / 2.0 / fw,
        "y": (head_y0 + head_y1 + 1) / 2.0 / fh,
        "span": max(head_x1 - head_x0, head_y1 - head_y0) / fh,
    }
    subj_ys, subj_xs = np.nonzero(mask_f > 0.45)
    centroid = {"x": float(subj_xs.mean() + 0.5) / fw, "y": float(subj_ys.mean() + 0.5) / fh}
    # radial extent of the subject from its centroid (for centre-out formation)
    dx = (subj_xs + 0.5) / fw - centroid["x"]
    dy = (subj_ys + 0.5) / fh - centroid["y"]
    max_radius = float(np.sqrt((dx * dx + dy * dy)).max()) if subj_xs.size else 0.5

    counts = {REGIONS[i]: int((region == i).sum()) for i in range(len(REGIONS))}
    manifest = {
        "blueprint_version": BLUEPRINT_VERSION,
        "builder": {"name": "tools/build_blueprint.py", "version": BUILDER_VERSION},
        "source": {
            "sha256": source_sha,
            "width": sw,
            "height": sh,
            "aspect": round(aspect, 6),
            "orientation_applied": True,
            "bytes": len(source_bytes),
        },
        "field": {
            "width": fw, "height": fh, "scale": field_scale, "dtype": "uint8",
            "layout": "planar",
            "binary": "fields.bin",
            "byte_length": len(blob),
            "sha256": _sha256_bytes(blob),
            "channels": [
                {"name": "luminance", "offset": 0, "meaning": "CLAHE luminance of the source (0..255)"},
                {"name": "mask", "offset": fw * fh, "meaning": "feathered subject alpha, flowers included (0..255)"},
                {"name": "hair", "offset": 2 * fw * fh, "meaning": "dark cool-tone hair weight, 0 on flowers (0..255)"},
                {"name": "accessory", "offset": 3 * fw * fh, "meaning": "jasmine garland accessory region weight (0..255)"},
                {"name": "region", "offset": 4 * fw * fh, "meaning": "region label per cell: 0 background, 1 hair, 2 skin, 3 clothing, 4 accessory, 5 other"},
            ],
        },
        "regions": {
            "legend": {str(k): v for k, v in REGIONS.items()},
            "counts": counts,
            "fractions": {k: round(v / float(fw * fh), 4) for k, v in counts.items()},
        },
        "segmentation": {
            "method": used_method,
            "rembg_model": "u2netp" if raw is not None else None,
            "binary_threshold": 0.5,
            "rect_margin": float(seg_cfg["rect_margin"]),
            "min_coverage": float(seg_cfg["min_coverage"]),
            "max_coverage": float(seg_cfg["max_coverage"]),
            "erode_pixels": int(seg_cfg["erode_pixels"]),
            "feather_pixels": float(seg_cfg["feather_pixels"]),
            "accessory": {
                "rule": "cream (v>0.50, b>0.32, |r-g|<0.075, 0<r-b<0.24, sat<0.42) inside subject, closed 9px, largest component >=200px, plus detached cream components >=60px within 8px of silhouette",
                "cream_rule": {"v_min": 0.50, "b_min": 0.32, "abs_r_minus_g_max": 0.075, "r_minus_b": [0.0, 0.24], "sat_max": 0.42},
                "close_px": 9, "min_component_px": 200, "reach_px": reach, "detached_min_px": 60,
            },
            "tone": {"local_contrast": contrast, "tiles": tiles},
            "hair_rule": {"darkness": "(0.36 - l)/0.16", "coolness": "(b - r + 0.05)/0.08", "region_threshold": 0.22},
        },
        "seed": int(seed),
        "hair": {"top_norm": round(hair_top, 4), "bottom_norm": round(hair_bottom, 4)},
        "accessory": {
            "bbox_norm": [round(x, 4) for x in acc_bbox],
            "centroid_norm": [round(x, 4) for x in acc_centroid],
            "field_fraction": round(float((region == 4).mean()), 4),
        },
        "head": {
            "pivot_norm": {"x": round(head_pivot["x"], 4), "y": round(head_pivot["y"], 4), "span": round(head_pivot["span"], 4)},
            "bbox_norm": [round(x, 4) for x in (head_x0 / fw, head_y0 / fh, (head_x1 + 1) / fw, (head_y1 + 1) / fh)],
        },
        "subject": {
            "centroid_norm": {"x": round(centroid["x"], 4), "y": round(centroid["y"], 4)},
            "max_radius_norm": round(max_radius, 4),
            "coverage": round(float((mask_f > 0.45).mean()), 4),
        },
        "eyes": {"visible": False, "regions": [], "reason": "eyes not visible in source pose"},
    }

    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "fields.bin").write_bytes(blob)
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    if debug_dir is not None:
        debug_dir.mkdir(parents=True, exist_ok=True)
        dbg = _debug_rgb(rgb, binary.astype(np.float32), accessory, hair_w)
        Image.fromarray(dbg).save(debug_dir / "source_regions.png")
        # field-resolution region map, enlarged for inspection
        palette = np.array([[8, 8, 8], [70, 120, 255], [255, 170, 90], [255, 80, 220], [255, 205, 70], [120, 200, 120]], np.uint8)
        reg_vis = palette[region]
        reg_vis = cv2.resize(reg_vis, (fw * 2, fh * 2), interpolation=cv2.INTER_NEAREST)
        Image.fromarray(reg_vis).save(debug_dir / "field_regions.png")
        Image.fromarray(M8).save(debug_dir / "field_mask.png")
        Image.fromarray(H8).save(debug_dir / "field_hair.png")
        Image.fromarray(L8).save(debug_dir / "field_luminance.png")
        Image.fromarray(A8).save(debug_dir / "field_accessory.png")

    print(f"Source {sw}x{sh}  sha256 {source_sha[:16]}…  method {used_method}")
    print(f"Field {fw}x{fh}  {len(blob):,} bytes  sha256 {manifest['field']['sha256'][:16]}…")
    print("Regions:", ", ".join(f"{REGIONS[i]}={counts[REGIONS[i]]}" for i in range(len(REGIONS))))
    print(f"Hair y span {hair_top:.3f}..{hair_bottom:.3f}  accessory bbox {acc_bbox}  head pivot {manifest['head']['pivot_norm']}")
    print(f"Wrote {out_dir / 'manifest.json'}")
    print(f"Wrote {out_dir / 'fields.bin'}")
    return manifest


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Build HER's private numeric portrait blueprint (never the photo).")
    ap.add_argument("--source", default="assets/source/HER.jpeg", help="local source photograph")
    ap.add_argument("--config", default=None, help="V1 config JSON (default config/default.json)")
    ap.add_argument("--out-dir", default="web/assets/portrait", help="directory for manifest.json + fields.bin")
    ap.add_argument("--field-scale", type=int, default=2, help="downsample factor from source pixels (default 2)")
    ap.add_argument("--seed", type=int, default=None, help="blueprint seed (default: particles.seed)")
    ap.add_argument("--debug-dir", default=None, help="optional directory for visual debug PNGs")
    args = ap.parse_args(argv)
    cfg = load_config(args.config)
    source = Path(args.source)
    if not source.is_absolute():
        source = PROJECT_ROOT / source
    out_dir = Path(args.out_dir)
    if not out_dir.is_absolute():
        out_dir = PROJECT_ROOT / out_dir
    debug_dir = None
    if args.debug_dir:
        debug_dir = Path(args.debug_dir)
        if not debug_dir.is_absolute():
            debug_dir = PROJECT_ROOT / debug_dir
    seed = int(args.seed if args.seed is not None else cfg["particles"]["seed"])
    build(source, out_dir, Path(args.config) if args.config else None, args.field_scale, seed, debug_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
