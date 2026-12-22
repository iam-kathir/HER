"""Cinematic timeline: photo -> assembly -> living portrait -> seamless return."""
from __future__ import annotations


def smoothstep(a: float, b: float, x: float) -> float:
    if b <= a:
        return float(x >= b)
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3.0 - 2.0 * t)


class Timeline:
    def __init__(self, cfg):
        self.duration = float(cfg.duration)
        st = cfg["timeline"]
        self.stages = {k: tuple(map(float, v)) for k, v in st.items()}

    def at(self, seconds: float) -> dict[str, float]:
        t = min(self.duration, max(0.0, seconds))  # stages are in seconds
        u = t / self.duration                       # motion phase is normalised
        fi_a, fi_b = self.stages["fade_in"]
        as_a, as_b = self.stages["assemble"]
        re_a, re_b = self.stages["return"]
        fo_a, fo_b = self.stages["fade_out"]

        photo = smoothstep(fi_a, fi_b, t)
        photo *= 1.0 - smoothstep(as_a, as_b, t)
        photo += smoothstep(re_a, re_b, t)
        photo *= 1.0 - smoothstep(fo_a, fo_b, t)

        particles = smoothstep(as_a, min(as_b, as_a + (as_b - as_a) * 0.7), t)
        particles *= 1.0 - smoothstep(re_a, re_b, t)

        return {
            "u": u,
            "photo_alpha": float(np_clip(photo)),
            "particle_alpha": float(np_clip(particles)),
            "assemble": smoothstep(as_a, as_b, t),
            "motion": smoothstep(self.stages["living"][0], self.stages["living"][0] + 0.5, t)
                      * (1.0 - smoothstep(re_a - 0.3, re_a, t)),
        }


def np_clip(v: float) -> float:
    return min(1.0, max(0.0, v))
