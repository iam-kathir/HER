"""HER — A Living LED Portrait. Command-line entry point."""
from __future__ import annotations

import argparse
from pathlib import Path

import numpy as np

from .config import load_config
from .core.image_loader import load_source
from .core.motion import face_pivot, head_box
from .core.particles import generate_particles
from .core.segmentation import subject_mask
from .rendering.preview import play_live, save_previews
from .rendering.renderer import Renderer
from .rendering.video import export_video


def build(args) -> tuple[Renderer, object]:
    cfg = load_config(args.config)
    if args.source:
        src = Path(args.source)
        cfg.data["source_image"] = str(src if src.is_absolute() else (Path.cwd() / src))
    if args.width:
        cfg.data["output"]["width"] = args.width
    if args.height:
        cfg.data["output"]["height"] = args.height
    if args.duration:
        cfg.data["output"]["duration_seconds"] = args.duration

    print(f"Loading photograph: {cfg.path('source_image')}")
    pc = cfg["particles"]
    rgb, lum = load_source(cfg.path("source_image"), cfg.width, cfg.height,
                           fit=cfg["output"].get("fit", "contain"),
                           contrast=float(pc.get("local_contrast", 0.0)),
                           contrast_tiles=int(pc.get("local_contrast_tiles", 8)))
    mask = subject_mask(rgb, cfg)
    face = head_box(mask, rgb)
    particles = generate_particles(mask, lum, cfg, face, rgb=rgb)
    print(f"Subject coverage {mask.mean():.1%} | {len(particles):,} particles | head box {face}")
    return Renderer(rgb, particles, cfg, face_pivot(face)), cfg


def self_check(renderer: Renderer, cfg) -> None:
    first = renderer.render(0.0)
    last = renderer.render(cfg.duration)
    assert first.shape == (cfg.height, cfg.width, 3)
    assert first.dtype == np.uint8
    diff = int(np.abs(first.astype(np.int16) - last.astype(np.int16)).max())
    mid = renderer.render(cfg.duration * 0.55)
    assert not np.allclose(mid, 0), "Living portrait frame is unexpectedly black"
    assert np.isfinite(mid).all()
    print(f"Self-check: loop boundary max delta {diff}/255, living frame OK")
    if diff > 2:
        print("  WARNING: loop boundary is not perfectly seamless")


def main() -> None:
    ap = argparse.ArgumentParser(description="HER — A Living LED Portrait")
    ap.add_argument("--config", default=None, help="Path to JSON config")
    ap.add_argument("--source", default=None, help="Override source photograph path")
    ap.add_argument("--mode", choices=("all", "video", "previews", "live", "check"), default="all")
    ap.add_argument("--width", type=int, default=None)
    ap.add_argument("--height", type=int, default=None)
    ap.add_argument("--duration", type=float, default=None)
    args = ap.parse_args()

    renderer, cfg = build(args)
    if args.mode in ("all", "previews"):
        paths = save_previews(renderer, cfg)
        print(f"Previews: {len(paths)} PNG files in {paths[0].parent}")
    if args.mode in ("all", "check"):
        self_check(renderer, cfg)
    if args.mode == "all" or args.mode == "video":
        out = export_video(renderer, cfg)
        print(f"Video: {out} ({out.stat().st_size / 1e6:.1f} MB)")
    if args.mode == "live":
        play_live(renderer, cfg)


if __name__ == "__main__":
    main()
