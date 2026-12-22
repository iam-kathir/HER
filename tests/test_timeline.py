from src.core.timeline import Timeline, smoothstep


def test_smoothstep():
    assert smoothstep(0, 1, -1) == 0
    assert smoothstep(0, 1, 2) == 1
    assert smoothstep(0, 1, 0.5) == 0.5


def test_timeline_stages_and_loop(tiny_cfg):
    tl = Timeline(tiny_cfg)
    start, end, living = tl.at(0.0), tl.at(tiny_cfg.duration), tl.at(1.0)
    assert start["photo_alpha"] == 0 and start["particle_alpha"] == 0
    assert end["photo_alpha"] == 0 and end["particle_alpha"] == 0
    assert start["assemble"] == 0.0 and end["assemble"] == 1.0
    assert living["particle_alpha"] > 0.9
    assert living["assemble"] == 1.0

    # No sudden jumps at the stage boundaries.
    for t in (0.15, 0.3, 0.75, 1.575, 1.8875):
        before, after = tl.at(t - 0.001), tl.at(t + 0.001)
        for key in ("photo_alpha", "particle_alpha", "assemble"):
            assert abs(after[key] - before[key]) < 0.02, (t, key)
