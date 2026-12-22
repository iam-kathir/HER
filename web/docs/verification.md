# Verification

Nothing here is claimed from code inspection alone: every item below was
executed on 21 Dec 2026 on Windows 11 with Node 24.15.0, Chrome 159 and
FFmpeg 8.1.2. Raw results: `output/v2/e2e-report.json`,
`output/v2/perf-report.json`; screenshots: `output/v2/screenshots/`; exported
clip: `output/v2/export/`.

## Commands

```powershell
cd D:\HER\web
npm test            # unit tests: node --test tests/unit/*.test.js
npm run test:e2e    # real Chrome via playwright-core; starts its own server

cd D:\HER
.\.venv\Scripts\python.exe -m pytest -q          # V1 suite (unchanged)
```

## Unit tests — 27 passed, 0 failed

DOM-free `node:test` suites under `web/tests/unit/`:

| File | Covers |
|---|---|
| `blueprint.test.js` | channel slicing by manifest offsets; rejection of wrong byte length, missing channels, out-of-range offsets; `loadBlueprint` SHA-256 verification (verified + mismatch). |
| `image-processor.test.js` | normalized tone field and stats over masked cells; percentile stretch ignores outliers; optional local contrast stays in [0,1]; `sampleTone` bilinear interpolation and edge clamping. |
| `settings.test.js` | defaults, clamping and junk fallback; persistence round-trip of whitelisted keys only; corrupt storage tolerated. |
| `layout.test.js` | `portraitFit` for wide/tall viewports; `clientToPortrait` is the inverse and maps the viewport centre to (0.5, 0.5). |
| `particles.test.js` | deterministic particle generation, counts and region quotas, accessory reservation. |
| `motion.test.js` | opening stages darkness → awakening → formation → completion; zero intensities stop all living motion; hair sways far more than clothing/flowers and scales with the hair setting; breathing and head movement are independent and controllable; reduced motion damps displacement. |
| `recorder.test.js` | MIME candidate choice (MP4 preferred, WebM fallback, unsupported → null) and extension mapping. |
| `server.test.js` | static server serves app files, rejects traversal and non-GET methods, 404s missing files. |
| `controls` helper | value formatting and editable-target detection. |

## End-to-end — 31 checks passed, 0 failed

`web/tests/e2e/run.mjs` boots its own `createStaticServer` on an ephemeral
port, launches the installed Chrome headless with WebGL enabled and drives the
real UI. Groups and key results:

| Group | What was asserted | Observed result |
|---|---|---|
| Boot & privacy | `state=live`, WebGL2 backend, bloom on, GPU string, 11,000 particles, accessory 605, blueprint `integrity=verified`, balanced settings, black body; zero console/page errors; every request same-origin local and non-image; DOM has no `<img>/<video>/<picture>/<iframe>/…` and no CSS image URLs; all required controls present and wired | 16 requests at boot, 32 overall, 0 errors; GPU `ANGLE (Intel UHD Graphics, Direct3D11)` |
| Opening sequence & picture quality | frozen-frame luminance statistics at t=0.35 / 1.6 / 3.3 / 8.2 s | darkness: 0 lit pixels; awakening: 34,714 lit; formation: 132,257; complete: 177,125 lit of 1.3 M px, peak 255, canvas mean 9.41; garland box 68.5% lit coverage, mean 62.6 → visibly bright but not washed out |
| Playback, replay & density | clock advances only while playing; Pause/Space; Replay button and `R` key restart from < 0.6 s; density select rebuilds 18,000 / 5,500 / 11,000 particles with correct reserved accessory counts and persists the profile | all passed; replay starts from black |
| Living-motion & look sliders | speed 0.5× vs 2× clock advance; particle size 0.6 vs 1.8 changes lit pixels > 1.5×; glow 0 vs 2 changes mean canvas luminance; hair 0 stops hair and flower sway, hair 2 sways hair ~4× more than clothing and ~4× more than the garland while the garland still sways; breathing 0/0.5/2 scales torso motion; movement 0/0.5/2 scales subtle head motion | hair2 0.00406 vs cloth 0 vs flower 0.00099 (normalized shift); breathing 0.00015 → 0.00058; movement 0.00018 → 0.00073; glow mean 4.31 → 19.81 |
| Reset, persistence, panel, chrome | Reset restores all defaults in state/DOM and clears `localStorage`; settings survive reload; `H` opens panel (focus on close, `aria-expanded=true`, opacity 1), `Esc` closes and returns focus; chrome auto-hides after 3.2 s and returns on pointer move | passed |
| Pointer light & ripple | pointer over portrait becomes active with normalized coordinates near centre; click adds 1–3 ripples; active pointer boosts local LED energy without a global flash; ripple adds a travelling wave; pointer leaving clears state | local boost ×1.272, total energy ×1.0063 (soft and local); ripple boost ×1.034 |
| Fullscreen | button enters fullscreen, `aria-pressed`/label switch to "Exit fullscreen", second click exits | passed in headless Chrome |
| Export | panel export closes panel, shows rec badge, disables button, restarts clock, browser download fires, status text and `aria-live` announce the file; `ffprobe` validates the saved clip | `her-living-led-portrait-20261221-222731.mp4` — 6,022,168 bytes, H.264 in MP4, 1440×900, 9.4 s (≈19 fps VFR), status "Saved … (6.0 MB, MP4 H.264)" |
| Performance | living-phase sample per density profile | see [performance.md](performance.md): 52.4 / 51.9 / 50.3 avgFps headless, JS work 0.65 / 1.12 / 1.8 ms per frame |
| Canvas 2D fallback | `?renderer=canvas2d` boots (no bloom), starts from pure black, renders 131,437 lit pixels at 8.2 s with garland lit, replay works, no errors | passed (1280×800 viewport) |
| Missing-blueprint state | route-abort `manifest.json` → 404 | app enters `state=error`, shows "Portrait blueprint not built yet…", mentions `npm run build:blueprint` and `HTTP 404`, no crash |
| Mobile viewport | 390×844 @2x mobile context: DPR 2, canvas 780×1688, 11,000 particles, no horizontal overflow, darkness 0 lit / living 147,724 lit, tap opens bottom-sheet panel inside the viewport, tap closes and pauses, range slider ≥ 28 px tall and > 200 px wide | passed, panel height 640 px |
| Reduced motion | `prefers-reduced-motion: reduce`: flag true, `motionScale = 0.55`, rec-dot animation `none`, hair sway damped and still alive, no errors | passed |

Notes on scope: the e2e run exercises one browser engine (Chrome 159 on
Windows). `ffprobe` confirmed an H.264/MP4 clip; the WebM fallback path is
exercised only by unit tests (`pickRecorderMime`, `mimeToExtension`) because
this Chrome build supports MP4 recording.

## Screenshots (reviewed)

All in `output/v2/screenshots/`, captured by the e2e run at 1440×900 (1×),
except mobile at 390×844 (2× → 780×1688 px image) and the missing-blueprint
state at 1100×760:

| File | Shows |
|---|---|
| `01_darkness.png` | Pure black opening (t = 0.35 s). |
| `02_awakening.png` | Clustered drifting LED dust (t = 1.6 s). |
| `03_formation.png` | Centre-outward assembly in progress with curved trails (t = 3.3 s). |
| `04_living_portrait.png` | Complete living LED portrait, bright jasmine garland on the right shoulder, restrained glow (t = 8.2 s). |
| `05_settings_panel.png` | Settings panel open over the living portrait with all sliders and their readouts. |
| `06_after_export.png` | Post-export state: badge hidden, button label restored. |
| `07_canvas2d_fallback.png` | Canvas 2D fallback renderer at 1280×800. |
| `08_missing_blueprint.png` | Setup screen when `manifest.json` is 404. |
| `09_mobile_living.png` | Mobile portrait viewport, living state. |
| `10_mobile_panel.png` | Mobile bottom-sheet panel fitting the 390×844 viewport. |

Earlier tuning stills are kept under `output/v2/prototype/` and
`output/v2/blueprint_debug/`.

## V1 regression check

V1 code paths were not modified except that `tools/build_blueprint.py` imports
`src.core.particles`, `src.core.segmentation` and `src.config` read-only.
`pytest` (12 tests) and the V1 output `output/her_led_portrait_final.mp4`
remain as previously verified (see [../../docs/v1-offline-renderer.md](../../docs/v1-offline-renderer.md)).
