import numpy as np

from src.core.particles import generate_particles


def test_particles_respect_grid_and_mask(tiny_cfg):
    h, w = tiny_cfg.height, tiny_cfg.width
    mask = np.zeros((h, w), np.float32)
    lum = np.full((h, w), 0.5, np.float32)
    yy, xx = np.mgrid[:h, :w]
    mask[((xx - w / 2) / 32) ** 2 + ((yy - h / 2) / 65) ** 2 < 1] = 1.0
    p = generate_particles(mask, lum, tiny_cfg, (40, 60, 40, 90))

    assert len(p) > 200
    assert np.all((p.x >= 0) & (p.x < w))
    assert np.all((p.y >= 0) & (p.y < h))
    assert p.radius.min() >= tiny_cfg["particles"]["min_radius"]
    assert p.radius.max() <= tiny_cfg["particles"]["max_radius"]
    assert np.all((p.intensity > 0) & (p.intensity <= 1))
    assert 0 < p.hair.mean() < 1


def test_particles_are_deterministic(tiny_cfg):
    mask = np.ones((tiny_cfg.height, tiny_cfg.width), np.float32)
    lum = np.linspace(0, 1, tiny_cfg.height * tiny_cfg.width, dtype=np.float32).reshape(mask.shape)
    a = generate_particles(mask, lum, tiny_cfg)
    b = generate_particles(mask, lum, tiny_cfg)
    assert np.array_equal(a.x, b.x)
    assert np.array_equal(a.intensity, b.intensity)
