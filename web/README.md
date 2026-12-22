# HER — A Living LED Portrait · web app (V2)

The interactive generation of HER: a local-first browser app that renders a
private numeric portrait blueprint as a living, white-on-black LED particle
portrait. Raw HTML/CSS/ES modules, no bundler, no CDN, no runtime
dependencies. The source photograph never enters this folder or the browser.

## Run it

```powershell
cd D:\HER\web
npm install                 # once — only playwright-core, for the test suite
npm run build:blueprint     # once — writes assets\portrait\ (git-ignored)
npm start                   # http://localhost:5173
```

- `npm run build:blueprint` invokes `..\.venv\Scripts\python.exe ..\tools\build_blueprint.py`,
  which needs the V1 Python environment (see the repository README).
- `npm start` runs `server.js`: a zero-dependency static server bound to
  `127.0.0.1:5173` (override with `HOST` / `PORT`). It serves only files
  inside `web/` and rejects path traversal.
- If `assets/portrait/` is missing the app shows a local setup screen with the
  build command instead of failing silently.
- `?renderer=canvas2d` forces the Canvas 2D fallback renderer (no bloom).

## Scripts

| Script | What it does |
|---|---|
| `npm start` | Start the local server on `http://localhost:5173`. |
| `npm test` | 27 DOM-free unit tests (`node --test tests/unit/*.test.js`). |
| `npm run test:e2e` | 31 checks in your installed Chrome via `playwright-core`; boots its own server on an ephemeral port and writes screenshots, the exported clip and reports to `..\output\v2\`. Needs FFmpeg/`ffprobe` on `PATH` and Chrome installed (override with `CHROME_PATH`). |
| `npm run build:blueprint` | Rebuild the private blueprint from `..\assets\source\HER.jpeg`. |

The tuning prototype stays available at `/prototype.html` on the running
server (it is what was visually validated before the full UI was built).

## Controls

Keyboard shortcuts are ignored while typing in a form control or when
Ctrl/Cmd/Alt is held.

| Action | Control | Shortcut |
|---|---|---|
| Play / pause | Transport bar button | `Space` |
| Replay formation | Transport bar button | `R` |
| Settings panel | Gear button | `H` |
| Close settings panel | Panel close button | `Esc` |
| Fullscreen on/off | Panel button | `F` |
| Export ~10 s clip | Panel button | `E` |

Settings in the panel: particle density (Performance 5,500 / Balanced 11,000 /
High Detail 18,000), particle size 0.5–2.0×, glow 0–2.0×, hair 0–2.0×,
breathing 0–2.0×, movement 0–2.0×, animation speed 0.25–3.0×, Reset settings.
Every slider has a live numeric readout and an `aria-label`.

Playback hints:

- The chrome (hint line + transport) fades out after 3.2 s of inactivity while
  the portrait is playing; move the pointer or press a key to bring it back.
- Moving the pointer over the portrait brightens nearby LEDs softly; clicking
  (or tapping) adds a travelling ripple (at most 3 live ripples, 1.8 s each).
- Opening the panel closes after the export starts, so the recording stays
  clean; the download is named `her-living-led-portrait-YYYYMMDD-HHMMSS.mp4`
  (or `.webm`).
- The whole opening takes about 6 s, living motion ramps in 5.9–7.6 s.

## Source map

```
web/
├─ index.html              app shell: canvas stage, hint, transport, settings panel,
│                          recording badge, setup screen, inline SVG favicon
├─ style.css               black stage, restrained glass panel, mobile bottom sheet,
│                          reduced-motion rules
├─ server.js               createStaticServer(webRoot); run directly for :5173
├─ prototype.html          standalone prototype used for visual tuning
├─ src/
│  ├─ main.js              HerApp: boot, blueprint load, rebuilds, rAF clock, resize,
│  │                       pointer events, perf counters (window.__herPerf / __herApp)
│  ├─ core/
│  │  ├─ blueprint.js      fetch manifest.json + fields.bin, SHA-256 check, planar decode
│  │  ├─ image-processor.js percentile tone stretch + unsharp (local contrast)
│  │  └─ settings.js       localStorage persistence (`her.settings.v2`)
│  ├─ particles/
│  │  └─ particle-system.js seeded sampling, tone → LED curve, region labels,
│  │                       reserved accessory quota, trajectory/drift parameters
│  ├─ animation/
│  │  ├─ timeline.js       TIMELINE, DENSITY_PROFILES, DEFAULT_SETTINGS, SETTING_LIMITS
│  │  └─ motion.js         PortraitMotion: opening A→D + living motion + pointer/ripples
│  ├─ rendering/
│  │  ├─ layout.js         portraitFit / clientToPortrait shared by renderers + UI
│  │  ├─ webgl-renderer.js WebGL2 additive LED point sprites + quarter-res bloom
│  │  └─ canvas2d-renderer.js fallback: additive radial-gradient sprites
│  ├─ export/recorder.js   ClipRecorder: MediaRecorder mime choice (MP4 → WebM)
│  ├─ ui/controls.js       panel, transport, shortcuts, chrome idle, export flow
│  └─ prototype.js         prototype page logic
└─ tests/
   ├─ unit/                fixture + blueprint, image-processor, settings, layout,
   │                       particles, motion, recorder, server tests
   └─ e2e/run.mjs          end-to-end real-browser verification
```

## Documentation

- [docs/architecture.md](docs/architecture.md) — how a frame is produced
- [docs/reference-image-handling.md](docs/reference-image-handling.md) — privacy boundary
- [docs/blueprint.md](docs/blueprint.md) — blueprint format and rebuild
- [docs/performance.md](docs/performance.md) — measured performance
- [docs/verification.md](docs/verification.md) — test runs, screenshots, export probe
- [docs/limitations-and-roadmap.md](docs/limitations-and-roadmap.md)

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Setup screen: "Portrait blueprint not built yet" | Run `npm run build:blueprint` from `web/`. |
| "Blueprint integrity check failed" | `fields.bin` and `manifest.json` are out of sync; rebuild the blueprint. |
| Export saves a `.webm` | This browser's `MediaRecorder` cannot produce MP4; the same clip is saved as WebM. |
| `npm run test:e2e` cannot find Chrome | Set `CHROME_PATH` to your Chrome/Edge executable. |
| Port 5173 busy | `$env:PORT=5174; npm start` (or stop the process using 5173). |
| Very low frame rate | Switch density to Performance, close other GPU-heavy tabs, or use a WebGL2-capable browser. |

## Privacy

- No analytics, no telemetry, no external requests, no service worker, no
  uploads. The page only requests its own files from `127.0.0.1`.
- The photograph is never in `web/`. Only the numeric blueprint is served.
- Settings live in `localStorage` under `her.settings.v2`; the export is a
  local Blob download handled by the browser and never leaves the machine.
- `web/assets/portrait/` is git-ignored (root `.gitignore`).
