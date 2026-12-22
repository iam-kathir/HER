"""Save still previews and offer a local pygame playback of the animation."""
from __future__ import annotations

from pathlib import Path

from PIL import Image

from ..config import Config
from .renderer import Renderer


def save_previews(renderer: Renderer, cfg: Config, out_dir: str | Path | None = None) -> list[Path]:
    directory = cfg.resolve(out_dir) if out_dir is not None else cfg.resolve(cfg["output"]["preview_dir"])
    directory.mkdir(parents=True, exist_ok=True)
    paths = []
    for t in cfg["output"]["preview_times"]:
        frame = renderer.render(float(t))
        dest = directory / f"frame_{float(t):05.2f}s.png"
        Image.fromarray(frame).save(dest)
        paths.append(dest)
    return paths


def play_live(renderer: Renderer, cfg: Config) -> None:
    """Optional GUI playback: python -m src.main --mode live."""
    import pygame

    pygame.init()
    screen = pygame.display.set_mode((cfg.width, cfg.height))
    pygame.display.set_caption("HER — A Living LED Portrait")
    clock = pygame.time.Clock()
    frame = 0
    running = True
    while running:
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                running = False
        img = renderer.render((frame % cfg.frame_count) / cfg.fps)
        surf = pygame.image.frombuffer(img.tobytes(), (cfg.width, cfg.height), "RGB")
        screen.blit(surf, (0, 0))
        pygame.display.flip()
        clock.tick(cfg.fps)
        frame += 1
    pygame.quit()
