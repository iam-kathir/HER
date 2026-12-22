# Architecture

HER V2 is a static, local-first browser application. One frame is a pure
function of `(time, settings, pointer state, particles, blueprint)`; nothing
is pre-rendered. The app is split into small ES modules with no build step.

```
index.html + style.css
      │
      ▼
  src/main.js  HerApp
      │  loadBlueprint() ── fetch manifest.json + fields.bin (SHA-256 verified)
      │        │
      │        ▼
      │  processPortrait()  tone field (percentile stretch + unsharp)
      │        │
      │        ▼
      │  generateParticles()  seeded particles: u, v, intensity, size, region,
      │        │              trajectory, drift, phases, region counts
      │        ▼
      │  PortraitMotion  ── per frame: Float32Array [u, v, intensity, sizeMul] × N
      │        │
      │        ▼
      │  WebGLRenderer (or Canvas2DRenderer fallback)
      │        │
      └─ Controls (ui/controls.js) ── DOM ↔ settings / transport / export / chrome
```

## Modules

| Layer | Module | Responsibility |
|---|---|---|
| Core | `core/blueprint.js` | Fetch `manifest.json` and `fields.bin` from `assets/portrait/`, verify the field SHA-256 with `crypto.subtle` (when available → `integrity: "verified"`), slice the five planar uint8 channels by manifest offsets. |
| Core | `core/image-processor.js` | Turns raw channels into the sampling field: masked percentile tone stretch (ignores outliers), luminance-weighted mask, 3×3 blur and unsharp `localContrast` (0.32) to keep hair strands readable. Also exports `sampleTone()` (bilinear, clamped). |
| Core | `core/settings.js` | Load/save/normalize settings in `localStorage` key `her.settings.v2`; corrupt or out-of-range values fall back to defaults/limits; only whitelisted keys persist. |
| Particles | `particles/particle-system.js` | Deterministic `generateParticles(portrait, manifest, {count})` seeded from the manifest seed (`20261221`) with `mulberry32` + integer hashes. Samples subject cells stratified by tone/mask with per-region weights (hair 0.88, skin 1.15). Reserves an accessory quota (`round(count × 0.055)`, min 24) from the accessory region, boosts garland LEDs (`max(led, 0.62) × 1.08`), and computes per-particle opening parameters (radial delay, curved control point, duration, drift cluster) and living parameters (hair phases, breathing weights, head weights, shimmer). |
| Animation | `animation/timeline.js` | Single source of truth for timings and ranges: `TIMELINE` (darkness 0–0.75 s, awakening 0.75–2.05 s, formation starts 1.4–4.95 s lasting 0.72–1.08 s → complete at 6.05 s, living ramp 5.9–7.6 s), `DENSITY_PROFILES` (5500/11000/18000), `DEFAULT_SETTINGS`, `SETTING_LIMITS`. |
| Animation | `animation/motion.js` | `PortraitMotion.computeAt(t, params, pointer)` fills the interleaved buffer `[u, v, intensity, sizeMul]` per particle. No WebGL/DOM dependency; unit-tested in Node. |
| Rendering | `rendering/layout.js` | `portraitFit()` (4% margin, aspect-preserving, centred) and `clientToPortrait()` shared by renderers and pointer handling so screen → portrait coordinates always agree. |
| Rendering | `rendering/webgl-renderer.js` | WebGL2, additive blending. Pass 1 draws `N` point-sprite quads with a procedural soft LED profile (core + inner + halo) at device resolution. Pass 2 redraws a bloom source at quarter resolution. Pass 3 composites bloom (tent blur) additively over the main target with strength `0.72 × glow`. Black clear colour, no alpha. |
| Rendering | `rendering/canvas2d-renderer.js` | Fallback for browsers without WebGL2 (or `?renderer=canvas2d`): additive (`lighter`) radial-gradient sprites, single pass, glow gain `0.55 + 0.45 × glow`, no bloom. |
| Export | `export/recorder.js` | `ClipRecorder`: chooses the first supported `MediaRecorder` MIME (`video/mp4;codecs=avc1*` then `video/webm;codecs=vp9|vp8`), captures the live canvas stream, returns a Blob. Pure helpers (`pickRecorderMime`, `mimeToExtension`) are unit-tested. |
| UI | `ui/controls.js` | Wires all buttons/sliders/keys to `HerApp`; manages the panel (focus, `aria-hidden`, `inert`), chrome idle timer (`CHROME_IDLE_MS = 3200`), fullscreen state, recording badge, export flow (`EXPORT_SECONDS = 10`), status and `aria-live` announcements. |
| App | `main.js` | `HerApp`: boot, renderer selection (WebGL2 → Canvas 2D), resize/DPR (capped at 2), rAF clock with `dt` clamped to 0.05 s, paused-but-dirty redraws, pointer/ripple input, density rebuilds, reset, replay, perf counters (`window.__herPerf`, `window.__herApp`). |

`src/main.js` boots on import (it expects the real DOM). Tests that need Node
import only the pure modules.

## Opening sequence (A → D)

All times are on the animation clock, scaled by the speed setting.

1. **Darkness (0–0.75 s).** Ramp `smoothstep` of the live/progress weights is
   0; particle intensity is 0, the canvas stays pure black.
2. **Awakening (0.75–2.05 s).** A subset of particles appears as drifting
   dust. Motes belong to 14 seed-derived clusters; each has a small Gaussian
   spawn offset (σ ≈ 0.026–0.028 in portrait units), a slow shared drift orbit
   (amplitude 0.018–0.04, angular speed 0.45–1.05 rad/s) and a soft glow.
3. **Formation (1.4 s → 6.05 s).** Every particle travels on a quadratic
   Bézier-like curve from its spawn point to its **exact** final grid sample.
   Start delay grows centre-outward with the particle's radius
   (`0.84 × r^1.12` + region offset + up to 0.06 s jitter), duration is
   0.72–1.08 s with smoothstep easing. The latest arrival is ≈ 6.05 s, so the
   whole opening lasts about 6 s (within the 5–8 s target).
4. **Living (ramp 5.9 → 7.6 s).** Once settled, every particle is at its exact
   target plus living displacement.

## Living motion

Computed per particle per frame in `PortraitMotion.computeAt` (portrait units
are fractions of the portrait height where not stated):

- **Hair breeze** (hair region): a travelling wave down each strand, with two
  phase/frequency components per particle from the root-to-tip hair coordinate,
  sparse gusts sweeping down the hair, amplitude ≈ `0.0075 × hair`. Each strand
  has its own phase, so hair never moves as one rigid sheet.
- **Jasmine garland (accessory):** treated as one stable piece attached to the
  hair: small local sway `0.002 × hair × sin(sharedPhase + v × 2.2)` plus the
  parent hair/head displacement. Denser, slightly brighter LEDs keep the
  flowers readable.
- **Breathing:** periodic torso rise/fall (`sin(2π·t / 4.6)`, period 4.6 s)
  weighted by region (clothing 1.0, skin 0.85, hair 0.4, accessory 0.15) with
  amplitude ≈ 0.0032 in v and a small radial horizontal component.
- **Subtle 2.5D head movement:** low-frequency head weights around the
  blueprint head pivot (`pivot_norm {x: 0.587, y: 0.2635}`) move the head/body
  region by a fraction of a percent of the portrait height so the silhouette
  stays stable.
- **Shimmer:** per-particle sinusoidal brightness modulation (amplitude 0.085,
  0.045 for the garland) at seed-derived phases.
- **Pointer light:** LEDs within a local radius of the active pointer get a
  soft intensity boost; total energy rises only slightly (local, not a flash).
- **Ripples:** clicks add up to 3 expanding rings (`RIPPLE_LIFETIME = 1.8 s`)
  that add a travelling brightness wave.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, hair, breathing
  and movement multipliers are scaled by 0.55, and CSS transitions/animations
  are disabled.

Eye blink/gaze are **not** implemented: the blueprint has `eyes.visible:
false` because the source is a back view (`regions: []`, reason "eyes not
visible in source pose"). Nothing is faked.

## Rendering details

- **LED look:** each particle is an additive white disc; the WebGL fragment
  shader sums a crisp core, an inner ring and a soft halo so dots stay round
  and legible on pure black without blooming into blobs.
- **Bloom:** quarter-resolution source pass + separable blur + additive
  composite scaled by `0.72 × glow`; glow 0 removes the bloom contribution.
- **Layout:** `portraitFit(W, H, aspect, margin = 0.04)` fits the 408:427
  portrait field inside any viewport; WebGL maps particles into the fit rect,
  Canvas 2D uses the same fit. Pointer coordinates use the inverse mapping.
- **DPR:** canvas backing store is `CSS size × min(2, devicePixelRatio)`.

## State and persistence

- `HerApp.settings` holds `{playing, densityProfile, particleSize, glow, hair,
  breathing, movement, speed}`. `playing` is never persisted.
- Changing `densityProfile` rebuilds particles (same blueprint, same seed) and
  preserves the clock and ripples. Other sliders are live uniforms/params.
- Reset restores defaults in memory, DOM and clears `localStorage`.
- Replay resets the clock to 0 and clears ripples.
