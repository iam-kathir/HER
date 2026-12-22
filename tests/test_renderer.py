import numpy as np


def test_render_shapes_and_loop(renderer, tiny_cfg):
    first = renderer.render(0.0)
    last = renderer.render(tiny_cfg.duration)
    assert first.shape == (tiny_cfg.height, tiny_cfg.width, 3)
    assert first.dtype == np.uint8
    assert np.array_equal(first, last), "loop boundary must be identical"
    assert int(first.max()) == 0, "frame 0 should be black before the cinematic fade-in"

    living = renderer.render(1.0)
    assert int(living.max()) > 40
    assert np.isfinite(living).all()
    assert float(living.mean()) > 0


def test_motion_is_periodic(renderer, tiny_cfg):
    from src.core.motion import move

    p = renderer.particles
    a = move(p, 0.0, tiny_cfg, renderer.pivot)
    b = move(p, 1.0, tiny_cfg, renderer.pivot)
    assert np.allclose(a[0], b[0], atol=1e-3)
    assert np.allclose(a[1], b[1], atol=1e-3)


def test_photo_stage_shows_original(renderer):
    frame = renderer.render(0.25)
    assert float(frame.mean()) > 20  # photograph visible during stage A


def test_splat_at_canvas_edge(renderer):
    n = len(renderer.particles)
    edge = np.arange(n) % 2 == 0
    x = np.where(edge, 0.0, renderer.w - 0.5).astype(np.float32)
    y = np.where(edge, 0.0, renderer.h - 0.5).astype(np.float32)
    out = renderer._splat(x, y, np.ones(n, dtype=np.float32))
    assert np.isfinite(out).all() and float(out.sum()) > 0
