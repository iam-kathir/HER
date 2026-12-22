# HER — A Living LED Portrait

A single photograph becomes a real-time, white-on-black LED particle portrait.
Thousands of small circular dots wake from darkness, drift, and assemble
centre-outward into a living portrait that keeps breathing, sways strand by
strand, and holds its jasmine garland steady.

Two generations live in this repository:

| | V2 — Interactive web app (primary) | V1 — Offline video renderer (legacy) |
|---|---|---|
| What | Localhost browser app at `http://localhost:5173` | Python pipeline writing an MP4 |
| Location | `web/` + `tools/build_blueprint.py` | `src/`, `tests/`, `config/`, `tools/` |
| Output | Live Canvas/WebGL portrait, optional in-browser clip export | `output/her_led_portrait_final.mp4` (1080×1920, 30 fps, 8 s, H.264) |
| Docs | [web/README.md](web/README.md) | [docs/v1-offline-renderer.md](docs/v1-offline-renderer.md) |

V1 is kept intact and still passes its tests; the V2 blueprint builder reuses
V1's segmentation and luminance code. V1's seamless-loop renderer is untouched.

## Quick start (V2)

Requirements: Node.js 22+ (tested on 24), Python 3.12/3.13 with the V1
requirements (only for building the blueprint), FFmpeg on `PATH` (only for the
clip-export check). Tested on Windows 11 and Chrome 159.

```powershell
# 1. Python environment + deps (only if the blueprint does not exist yet)
cd D:\HER
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# 2. Build the private numeric blueprint from assets\source\HER.jpeg
#    (writes web\assets\portrait\manifest.json + fields.bin; git-ignored)
cd D:\HER\web
npm run build:blueprint

# 3. Start the local server
npm start
# → http://localhost:5173
```

`web/` has no runtime dependencies. Only `npm install` in `web/` is needed for
the optional test suite (`playwright-core`, which drives your installed Chrome).

## The photograph never reaches the browser

The source image `assets/source/HER.jpeg` lives **outside** the web root. The
server in `web/server.js` serves only files inside `web/` on `127.0.0.1`, and
the browser receives just a numeric blueprint (`manifest.json` + `fields.bin`:
luminance, mask, hair weight, accessory weight and region labels on a 408×427
grid, SHA-256 verified). No JPEG, no `<img>`, no canvas image, no crossfade to
the photo. There are no uploads, telemetry, CDNs or third-party requests; the
only stored data is your own settings in `localStorage`.

Details: [web/docs/reference-image-handling.md](web/docs/reference-image-handling.md).

## Opening sequence and living motion

| Phase | Clock | What you see |
|---|---|---|
| **A — Darkness** | 0.0–0.75 s | Pure black canvas. |
| **B — Awakening** | 0.75–2.05 s | Clustered LED motes drift in soft glowing dust. |
| **C — Formation** | 1.4–6.05 s | Dots sweep centre-outward on curved, time-jittered trajectories to exact final targets. |
| **D — Living portrait** | 5.9 s → | Complete portrait: per-strand hair breeze, gentle breathing, subtle 2.5D head motion, shimmer; garland stays attached and relatively stable. |

The opening lasts about 6 seconds; living motion ramps in from 5.9 s and is
fully on at 7.6 s. Speed is adjustable from 0.25× to 3×. Eye blink/gaze are
deliberately disabled: the source is a back view, so the blueprint records
`eyes.visible: false`.

## Controls

Every control changes the live animation immediately and is keyboard
accessible.

| Control | Default | Range / options | Effect |
|---|---|---|---|
| Play / Pause (`Space`) | playing | — | Freezes or resumes the clock |
| Replay formation (`R`) | — | — | Restarts A→D from darkness |
| Particle density | Balanced (11,000) | Performance 5,500 · Balanced 11,000 · High 18,000 | Rebuilds particles deterministically; flowers keep a reserved ~5.5% share |
| Particle size | 1.0× | 0.5×–2.0× | LED dot sprite size |
| Glow intensity | 1.0× | 0–2.0× | Bloom + halo energy |
| Hair breeze | 1.0× | 0–2.0× | Per-strand hair sway (garland follows at a fraction; clothing is unaffected) |
| Breathing | 1.0× | 0–2.0× | Torso rise/fall |
| Movement | 1.0× | 0–2.0× | Subtle 2.5D head/shoulder motion |
| Animation speed | 1.0× | 0.25×–3.0× | Clock rate |
| Fullscreen (`F`) | off | — | Fullscreen API toggle |
| Reset settings | — | — | Restores defaults, clears stored settings |
| Export clip (`E`) | — | ~10 s MP4, WebM fallback | Records the live canvas via `MediaRecorder` and downloads it locally |
| Settings panel (`H`) | closed | — | Slide-in panel; `Esc` closes it |
| Pointer light | — | — | LEDs near the cursor brighten softly; click sends a travelling ripple |

Mouse/touch move and click over the portrait drive the pointer light and
ripples in portrait space. Chrome (UI) auto-hides after 3.2 s of idling while
playing and returns on pointer movement or key press. `prefers-reduced-motion`
damps living motion to 0.55× and removes UI transitions.

Settings that persist across reloads (key `her.settings.v2`): density profile,
particle size, glow, hair, breathing, movement, speed. `playing` is not
persisted and the app always opens at the start of the formation sequence.

## Repository layout

```
HER/
├─ web/                          V2 local-first browser app
│  ├─ index.html, style.css      UI shell, inline SVG favicon, setup screen
│  ├─ server.js                  zero-dependency static server, 127.0.0.1:5173
│  ├─ src/
│  │  ├─ main.js                 app orchestrator (clock, rAF, resize, perf)
│  │  ├─ core/                   blueprint decode + hash, tone processing, settings
│  │  ├─ particles/              deterministic particle generation (seeded)
│  │  ├─ animation/              opening timeline, motion synthesis
│  │  ├─ rendering/              layout fit, WebGL2 bloom renderer, Canvas2D fallback
│  │  ├─ export/                 MediaRecorder clip recorder (MP4 → WebM)
│  │  ├─ ui/                     controls, panel, shortcuts, chrome idle, export flow
│  │  └─ prototype.js            prototype page used for visual tuning
│  ├─ prototype.html             prototype harness (validated before full UI)
│  ├─ tests/unit/                27 DOM-free node:test unit tests
│  ├─ tests/e2e/run.mjs          31-check real-Chrome end-to-end suite
│  ├─ assets/portrait/           PRIVATE generated blueprint (git-ignored)
│  └─ docs/                      architecture, privacy, blueprint, performance, verification, roadmap
├─ tools/build_blueprint.py      offline photo → numeric blueprint builder
├─ src/, tests/, config/         V1 offline Python renderer (untouched, still passing)
├─ docs/v1-offline-renderer.md   original V1 documentation
├─ output/                       rendered V1 MP4/previews + V2 reports/screenshots (git-ignored)
├─ assets/source/                PRIVATE source photograph (git-ignored)
├─ LICENSE                       MIT
└─ THIRD_PARTY_NOTICES.md        MIT attribution for the reference repo + dev deps
```

## Documentation

- [web/README.md](web/README.md) — app quick start, scripts, controls, troubleshooting
- [web/docs/architecture.md](web/docs/architecture.md) — module map, data flow, motion and rendering
- [web/docs/reference-image-handling.md](web/docs/reference-image-handling.md) — how the photo stays private
- [web/docs/blueprint.md](web/docs/blueprint.md) — blueprint format, rebuild, reproducibility
- [web/docs/performance.md](web/docs/performance.md) — measured frame rates and method
- [web/docs/verification.md](web/docs/verification.md) — what was tested, with results and screenshots
- [web/docs/limitations-and-roadmap.md](web/docs/limitations-and-roadmap.md) — honest limits and next steps

## Testing

```powershell
cd D:\HER\web
npm test            # 27 unit tests (node:test, no browser needed)
npm run test:e2e    # 31 checks in your installed Chrome; writes output\v2\...
```

Latest verified runs (21 Dec 2026): unit 27/27, e2e 31/31 in headless Chrome
159 on Windows 11, exported clip verified with `ffprobe` as H.264 MP4
1440×900, 9.4 s, 6.0 MB. V1 Python suite: 12/12 pytest passing, V1 outputs
untouched. See [web/docs/verification.md](web/docs/verification.md).

## Privacy and licensing

The source photograph, the derived blueprint and everything under `output/`
are git-ignored and stay on this machine. This project is MIT licensed
([LICENSE](LICENSE)); third-party notices, including the MIT license of the
reference repository `animated-ASCII-portrait`, are in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
