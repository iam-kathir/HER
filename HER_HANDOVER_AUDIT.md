# HER — Handover Audit

Audit date: 2026-12-22 (local machine, Windows 11, Node v24.15.0, `.venv` Python 3.13.17, FFmpeg 8.1.2-full_build).
Scope: repository state before resuming work. Findings below are separated into **verified by direct inspection** and **assumptions / not yet verified**.

## 1. Repository and Git state

**Verified**

- `D:\HER` is **not a Git repository** (`git status` / `git log` return `fatal: not a git repository`). There is no `.git`, no branch, no commit history, and therefore no local diff of the predecessor's last edits.
- Root contains V1 (Python offline renderer) and V2 (browser app under `web/`):
  - V1: `src/`, `config/`, `tests/`, `.venv/`, `assets/`, `tools/`, `output/`, `requirements.txt`.
  - V2: `web/index.html`, `web/style.css`, `web/server.js`, `web/src/**`, `web/tests/**`, `web/assets/portrait/{manifest.json,fields.bin}`, `web/docs/**`, `web/README.md`.
- Existing handover documentation before this audit: root `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `web/README.md`, `web/docs/{architecture,blueprint,limitations-and-roadmap,performance,reference-image-handling,verification}.md`, `docs/v1-offline-renderer.md`.
- The required `HER_HANDOVER_AUDIT.md`, `HER_REFERENCE_TECHNIQUE_AUDIT.md`, `HER_PROGRESS_LOG.md`, and `HER_VISUAL_QA.md` did **not** exist at audit time.
- A stray `her_repo_summary.js` existed at repo root from an earlier assistant workflow attempt (temporary audit artifact, not part of V1/V2).
- `output/v2/e2e-report.json` and `output/v2/perf-report.json` are dated 2026-12-21 22:27 local; docs/README/package.json are dated 22:30–22:32.

## 2. What the predecessor built (verified by reading code/docs)

### V1 — offline Python renderer (preserved, not modified in this session)

- Pipeline: EXIF/CLAHE luminance → subject segmentation (rembg `u2netp` with GrabCut/colour fallbacks) and jasmine accessory inclusion → jittered-grid particles → 2.5D motion (head sway, hair wave, shimmer) → smoothstep timeline → disc-kernel splatting + additive glow → raw frames piped to FFmpeg H.264.
- Config: `config/default.json` (1080×1920, 30 fps, 8.0 s, seed 20261221, spacing 7, particle radius 1.6–3.3, glow sigma 3.5/strength 0.5, crf 18).
- Tests: `tests/` pytest suite (12 tests claimed passing in previous report; not yet re-run in this session).

### V2 — `web/` local-first browser app

**Architecture (as implemented)**

- Local Node static server (`web/server.js`) serves only `web/` on `127.0.0.1:5173`. Source image lives at `assets/source/HER.jpeg`, outside `web/`.
- Browser loads blueprint manifest + `fields.bin` (871,080 bytes = 5 × 408 × 427 uint8 planar channels: luminance, mask, hair, accessory, region), validates offsets and SHA-256, and never fetches/decodes an image.
- Modules:
  - `core/blueprint.js` — fetch/validate/parse blueprint.
  - `core/image-processor.js` — masked 3–97% percentile luminance stretch, 3×3 box blur, unsharp local contrast 0.32, `tone` + `detail` fields.
  - `core/settings.js` — localStorage persistence (`her.settings.v2`).
  - `particles/particle-system.js` — seeded RNG, weighted best-candidate blue-noise cell selection, per-region preset quotas (jasmine reserved ~5.5%), typed-array particle store, opening schedule and living-motion parameters.
  - `animation/timeline.js` — opening timings and density profiles 5,500 / 11,000 / 18,000.
  - `animation/motion.js` — interleaved `Float32Array` `[u, v, intensity, sizeMul]`, darkness/awakening/formation/living phases, hair waves, breathing, 2.5D head motion, shimmer, pointer light, ripples.
  - `rendering/layout.js`, `webgl-renderer.js` (point sprites + quarter-res additive bloom), `canvas2d-renderer.js` (fallback).
  - `export/recorder.js` — MediaRecorder canvas capture (10 s, MP4/H.264 preferred, WebM fallback).
  - `ui/controls.js`, `main.js` — UI sync, keyboard shortcuts, chrome auto-hide, DPR cap 2, visibility handling, `window.__herApp` / `window.__herPerf`.
- Blueprint manifest currently has `"eyes": { "visible": false, "regions": [], "reason": "eyes not visible in source pose" }` (verified in `web/assets/portrait/manifest.json`). **This does not match the handover requirement `manifest.eyes = []` and there is no eye module in the repository.**

**Documented features/controls**

- Play/Pause (Space), Replay (R), Fullscreen (F), Settings (H), Reset, Export (E in docs; check actual key binding), Density select, sliders for Size, Glow, Hair, Breathing, Movement, Speed, pointer light + click ripple, reduced motion 0.55×, chrome auto-hide 3.2 s.
- Documented opening: darkness 0–0.75 s → awakening 0.75–2.05 s → formation starts 1.4–4.95 s, each flight 0.72–1.08 s (completes ≈6.05 s) → living ramp 5.9–7.6 s. This is slightly under the handover's ~7 s target but inside its 5–8 s "approximately" range; configurable timing is in `timeline.js`.

## 3. Latest activity and visual regression (verified by timestamps + direct screenshot inspection)

**Most recent predecessor activity (2026-12-21 23:51–23:56)** was an unfinished visual iteration:

- Modified code at 23:53–23:55: `web/src/core/image-processor.js`, `web/src/rendering/{layout.js,webgl-renderer.js,canvas2d-renderer.js}`, `web/src/particles/particle-system.js`, `web/src/animation/motion.js`, `web/tests/e2e/_shoot.mjs`.
- Captured `output/v2/baseline/*` and `output/v2/iter1/*` screenshots at 23:51–23:56.
- Docs, unit/e2e tests, and reports were last updated at 22:27–22:32 **before** those code edits, so the recorded 31/31 e2e pass and 27 unit tests do not cover the latest code.

**Screenshot comparison (images opened and inspected directly):**

| Image | Observation |
|---|---|
| `output/v2/screenshots/04_living_portrait.png` (22:27 baseline) | Recognizable bright LED portrait, but noisy/sparkly; shoulder/highlights blown out; dark hair is sparse. |
| `output/v2/iter1/v1_balanced.png` (23:55, latest code) | **Severely dimmer and sparser**; portrait barely reads, noise-like tiny dots. Visually worse than the 22:27 baseline for recognizability. |
| `output/v2/iter1/v1_closeup_shoulder.png` / `v1_closeup_balanced.png` | Mostly black with tiny dim dots; garland cluster dim; lack of cohesive LED circles. |
| `output/v2/iter1/v1_high.png` | Denser but still much too dark; hair outline hints only. |
| `output/v2/iter1/v1_performance.png` | Sparse dim dots with a small bright blocky/glowing garland–shoulder zone. |
| `output/v2/iter1/v1_formation.png`, `v1_awakening.png` | Dim diffuse clusters, low visibility. |
| `output/v2/baseline/04_closeup_before.png` | Effectively black with faint noise; not a useful visual baseline. |

**Likely cause (code-verified, visual effect confirmed by screenshots):**

- `image-processor.js` and `particle-system.js` now compute a `tone` field plus low per-region `brightness` (hair ≈0.1–0.3, clothing ≈0.1–0.3 for low-mid tone).
- `webgl-renderer.js` fragment shader renders a hard core only inside radius 0.2 of point-sprite coordinate space, with weak halo outside; combined with `ledPointPx ≈ 3.9 px` at 1440×900, each LED is a sub-pixel bright core with mostly faint halo — hence dim, noisy dots.
- `layout.js` `ledPointPx` was reduced to `fitHeight * 0.0047` and density-clamped.
- No rollback is available (no Git). The correct path is to tune the existing implementation back to a coherent, bright-but-controlled LED look while keeping the blue-noise spacing and luminance improvements.

## 4. Gaps against the handover requirements

**Verified gaps / mismatches**

1. **Eyes contract:** manifest uses `eyes: {visible:false, regions:[]}` instead of `eyes: []`; no eye module exists; no synthetic frontal-portrait eye test. Handover requires `manifest.eyes = []`, blink/gaze disabled for HER, eye module kept available and tested with a synthetic frontal fixture.
2. **Reference technique audit:** `HER_REFERENCE_TECHNIQUE_AUDIT.md` is missing; the reference repo (`https://github.com/aiwithaarzoo/animated-ASCII-portrait`, MIT) has not been re-read/audited by this session yet.
3. **Docs staleness:** README/docs claim tests and performance from 22:27 and describe code before the 23:53–23:55 edits. They also state no eye module exists, conflicting with handover.
4. **Visual quality regression:** latest render is unacceptably dark/noisy vs baseline (see §3).
5. **Opening duration:** documented formation completes ≈6.05 s, slightly shorter than the ~7 s target (inside 5–8 s window). Needs a deliberate decision/tuning and configurable timing.
6. **Shortcut mismatch:** root README lists `E` for export, but `ui/controls.js` binds only Space, R, F, H; verify whether `E` should be added or docs corrected.
7. **No progress/visual QA logs:** `HER_PROGRESS_LOG.md`, `HER_VISUAL_QA.md` missing.
8. **Unverified test claims:** this session has not yet run V1 pytest, V2 unit tests, V2 e2e, blueprint rebuild/hash check, or performance benchmarks.

**Assumptions / things to re-check while implementing**

- The 12/21 22:27 e2e/export artifacts were produced from the earlier baseline code; after tuning they must be regenerated.
- The reference repo's exact technique list (local contrast, 3/97 stretch, feathered silhouette, hair-strand hashing, gust wind, outer loose strands, lower-body breathing, elliptical eye blink/gaze, low-res additive bloom, dust motes, cursor ripples) still needs direct source confirmation and classification.
- Performance claims (≈50 fps headless on Intel UHD, 0.65–1.8 ms/frame JS work) need re-measurement on this machine (RTX 4060 reported by user, headless Chrome may still use a software/virtualized GPU).
- V1 may have its own unrelated issues; preserve it and run its tests without changing its behavior.

## 5. Current state summary

- **Launchability:** V2 is complete enough to boot locally with `cd web && npm start` (blueprint assets present at `web/assets/portrait/`), but the current visual iteration is too dim and must be fixed before calling it shippable.
- **Working components to preserve:** static server/privacy boundary, blueprint loading + SHA validation, typed-array motion architecture, WebGL2 renderer structure, Canvas2D fallback, UI/controls/settings/export scaffolding, V1 untouched.
- **Blocking issues for handover acceptance:** visual regression, eye contract/module, missing audits/logs, stale tests/docs, reference technique audit, unverified tests/benchmarks.

## 6. Recommended next step (executed in this session)

1. Read remaining source/tests/builder/report files, snapshot a backup of current `web/src` (no Git) before edits.
2. Re-run baseline test suites (V1 pytest, V2 unit, V2 e2e) to establish actual pass/fail.
3. Fix LED rendering/tone mapping in the existing implementation; iterate with screenshots (`_shoot.mjs`/e2e) and compare against 22:27 baseline.
4. Add `core/eye-motion.js` (elliptical eye cells for synthetic frontal fixtures) + builder/manifest contract `eyes: []`, tests.
5. Improve/tune opening timing, hair/breathing/head motion, controls, export shortcut mismatch, and verify every control changes output.
6. Re-audit reference repo source and write `HER_REFERENCE_TECHNIQUE_AUDIT.md`.
7. Run full verification (both backends, privacy, controls, replay/pause, resize, reduced motion, export, perf, V1 regression), capture and inspect required screenshots, update docs and logs.
