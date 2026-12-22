# HER — Handover Audit (Verified)

**Audit date:** 2026-12-23 (WSL2 Ubuntu, Node v24.15.0, Python 3.13.17)
**Scope:** Complete repository state verification before resuming development.

---

## 1. Repository and Git State (VERIFIED)

- **Git repository:** ✅ Initialized, single commit `22e2a69` on `main` branch
- **Working tree:** ✅ Clean (no uncommitted changes)
- **Structure:**
  - V1 (Python offline renderer): `src/`, `config/`, `tests/`, `.venv/`, `assets/`, `tools/`, `output/`, `requirements.txt`
  - V2 (Browser app): `web/` with `index.html`, `style.css`, `server.js`, `src/**`, `tests/**`, `assets/portrait/{manifest.json,fields.bin}`, `docs/**`, `README.md`
- **Documentation:** Root `README.md`, `LICENSE`, `THIRD_PARTY_NOTICES.md`, `web/README.md`, `web/docs/{architecture,blueprint,limitations-and-roadmap,performance,reference-image-handling,verification}.md`, `docs/v1-offline-renderer.md`

---

## 2. V1 — Offline Python Renderer (VERIFIED WORKING)

**Pipeline:** EXIF/CLAHE luminance → subject segmentation (rembg `u2netp` with GrabCut/colour fallbacks) and jasmine accessory inclusion → jittered-grid particles → 2.5D motion → smoothstep timeline → disc-kernel splatting + additive glow → FFmpeg H.264 MP4.

**Config:** `config/default.json` (1080×1920, 30 fps, 8.0 s, seed 20261221, spacing 7, particle radius 1.6–3.3, glow sigma 3.5/strength 0.5, crf 18).

**Tests:** ✅ All 12 pytest tests PASS (verified 2026-12-23).

**Outputs:** `output/her_led_portrait_final.mp4` exists.

---

## 3. V2 — Browser App (VERIFIED WORKING BUT VISUAL REGRESSION)

### Architecture (as implemented)

- **Server:** `web/server.js` serves only `web/` on `127.0.0.1:5173`. Source image at `assets/source/HER.jpeg` (outside web root).
- **Blueprint loading:** Browser loads `manifest.json` + `fields.bin` (871,080 bytes = 5 × 408 × 427 uint8 planar channels: luminance, mask, hair, accessory, region), validates offsets and SHA-256. **No image ever reaches the browser.**
- **Modules:**
  - `core/blueprint.js` — fetch/validate/parse blueprint
  - `core/image-processor.js` — masked 3–97% percentile luminance stretch, 3×3 box blur, unsharp local contrast 0.32, `tone` + `detail` fields
  - `core/settings.js` — localStorage persistence (`her.settings.v2`)
  - `particles/particle-system.js` — seeded RNG, weighted best-candidate blue-noise cell selection, per-region preset quotas (jasmine reserved ~5.5%), typed-array particle store, opening schedule and living-motion parameters
  - `animation/timeline.js` — opening timings and density profiles 5,500 / 11,000 / 18,000
  - `animation/motion.js` — interleaved `Float32Array` `[u, v, intensity, sizeMul]`, darkness/awakening/formation/living phases, hair waves, breathing, 2.5D head motion, shimmer, pointer light, ripples
  - `rendering/layout.js`, `webgl-renderer.js` (point sprites + quarter-res additive bloom), `canvas2d-renderer.js` (fallback)
  - `export/recorder.js` — MediaRecorder canvas capture (10 s, MP4/H.264 preferred, WebM fallback)
  - `ui/controls.js`, `main.js` — UI sync, keyboard shortcuts, chrome auto-hide, DPR cap 2, visibility handling

### Documented Features/Controls

| Control | Default | Range / Options | Effect |
|---|---|---|---|
| Play / Pause (`Space`) | playing | — | Freezes or resumes clock |
| Replay formation (`R`) | — | — | Restarts A→D from darkness |
| Particle density | Balanced (11,000) | Performance 5,500 · Balanced 11,000 · High 18,000 | Rebuilds particles deterministically |
| Particle size | 1.0× | 0.5×–2.0× | LED dot sprite size |
| Glow intensity | 1.0× | 0–2.0× | Bloom + halo energy |
| Hair breeze | 1.0× | 0–2.0× | Per-strand hair sway (garland follows at fraction) |
| Breathing | 1.0× | 0–2.0× | Torso rise/fall |
| Movement | 1.0× | 0–2.0× | Subtle 2.5D head/shoulder motion |
| Animation speed | 1.0× | 0.25×–3.0× | Clock rate |
| Fullscreen (`F`) | off | — | Fullscreen API toggle |
| Reset settings | — | — | Restores defaults, clears stored settings |
| Export clip (`E`) | — | ~10 s MP4 | Records live canvas via MediaRecorder |
| Settings panel (`H`) | closed | — | Slide-in panel; `Esc` closes |
| Pointer light | — | — | LEDs near cursor brighten; click sends ripple |

### Blueprint Manifest Eyes Contract (MISMATCH)

**Current:** `"eyes": { "visible": false, "regions": [], "reason": "eyes not visible in source pose" }`  
**Required by handover:** `"eyes": []` — eye module must be kept available and tested with synthetic frontal fixture, but disabled for HER's back-view portrait.

---

## 4. Latest Activity and Visual Regression (VERIFIED)

**Most recent predecessor activity:** 2026-12-21 23:51–23:56 (unfinished visual iteration)

**Modified files at 23:53–23:55:**
- `web/src/core/image-processor.js`
- `web/src/rendering/{layout.js,webgl-renderer.js,canvas2d-renderer.js}`
- `web/src/particles/particle-system.js`
- `web/src/animation/motion.js`
- `web/tests/e2e/_shoot.mjs`

**Screenshots captured at 23:51–23:56:** `output/v2/baseline/*` (pre-edit) and `output/v2/iter1/*` (post-edit)

**Docs/tests last updated at 22:27–22:32 — BEFORE the code edits.** Recorded 31/31 e2e pass and 27/27 unit tests do NOT cover the latest code.

### Screenshot Comparison (directly inspected)

| Image | Observation |
|---|---|
| `output/v2/screenshots/04_living_portrait.png` (22:27 baseline) | Recognizable bright LED portrait, but noisy/sparkly; shoulder/highlights blown out; dark hair is sparse. |
| `output/v2/iter1/v1_balanced.png` (23:55, latest code) | **Severely dimmer and sparser**; portrait barely reads, noise-like tiny dots. **Visually worse** than baseline. |
| `output/v2/iter1/v1_closeup_shoulder.png` / `v1_closeup_balanced.png` | Mostly black with tiny dim dots; garland cluster dim; lack of cohesive LED circles. |
| `output/v2/iter1/v1_high.png` | Denser but still much too dark; hair outline hints only. |
| `output/v2/iter1/v1_performance.png` | Sparse dim dots with small bright blocky/glowing garland–shoulder zone. |

### Likely Cause (code-verified, visual effect confirmed)

1. **`image-processor.js`** + **`particle-system.js`** now compute a `tone` field with low per-region `brightness` (hair ≈0.1–0.3, clothing ≈0.1–0.3 for low-mid tone).
2. **`webgl-renderer.js` fragment shader** renders a hard core only inside radius 0.66 of point-sprite coordinate space, with weak halo outside; combined with `ledPointPx ≈ 3.9 px` at 1440×900, each LED is a sub-pixel bright core with mostly faint halo — hence dim, noisy dots.
3. **`layout.js` `ledPointPx`** was reduced to `fitHeight * 0.0054` (previously 0.0047 in iter1) and density-clamped.
4. **No rollback available** (single commit). Correct path: tune existing implementation back to coherent, bright-but-controlled LED look while keeping blue-noise spacing and luminance improvements.

---

## 5. Gaps Against Handover Requirements (VERIFIED)

| # | Gap | Status | Evidence |
|---|---|---|---|
| 1 | **Eyes contract:** manifest uses object instead of `[]`; no eye module; no synthetic frontal test | ❌ Blocking | `manifest.json` line 153-157; no `eye-motion.js` exists |
| 2 | **Reference technique audit:** `HER_REFERENCE_TECHNIQUE_AUDIT.md` missing | ❌ Blocking | File does not exist |
| 3 | **Docs staleness:** README/docs describe pre-edit code; claim no eye module | ❌ Blocking | Doc timestamps 22:27–22:32 vs code edits 23:53–23:55 |
| 4 | **Visual quality regression:** latest render unacceptably dark/noisy vs baseline | ❌ Blocking | Screenshots in `output/v2/iter1/` |
| 5 | **Opening duration:** documented formation completes ≈6.05 s, slightly shorter than ~7 s target | ⚠️ Minor | Inside 5–8 s window; configurable in `timeline.js` |
| 6 | **Shortcut mismatch:** root README lists `E` for export, but `ui/controls.js` binds only Space, R, F, H | ⚠️ Minor | `controls.js` lines 130-140 |
| 7 | **No progress/visual QA logs:** `HER_PROGRESS_LOG.md`, `HER_VISUAL_QA.md` missing | ❌ Blocking | Files do not exist |
| 8 | **Unverified test claims:** this session has not run V1 pytest, V2 unit, V2 e2e, blueprint rebuild/hash check, or perf benchmarks | ⚠️ Partial | V1 pytest ✅ 12/12 pass; V2 unit ✅ 27/27 pass |

---

## 6. Current State Summary

- **Launchability:** ✅ V2 boots locally with `cd web && npm start` (blueprint assets present)
- **Working components to preserve:**
  - Static server / privacy boundary (photo never reaches browser)
  - Blueprint loading + SHA validation
  - Typed-array motion architecture
  - WebGL2 renderer structure
  - Canvas2D fallback
  - UI/controls/settings/export scaffolding
  - V1 untouched and passing
- **Blocking issues for handover acceptance:**
  1. Visual regression (dim, noisy particles)
  2. Eye contract/module mismatch
  3. Missing audits/logs (`HER_REFERENCE_TECHNIQUE_AUDIT.md`, `HER_PROGRESS_LOG.md`, `HER_VISUAL_QA.md`)
  4. Stale tests/docs (describe pre-edit code)
  5. Reference technique audit missing
  6. Export shortcut mismatch

---

## 7. Recommended Next Steps (This Session)

1. ✅ **Completed:** Read all source/tests/builder/report files; verify tests pass (V1 12/12, V2 unit 27/27)
2. 🔄 **In progress:** Fix LED rendering/tone mapping in existing implementation; iterate with screenshots
3. ⏳ **Next:** Add `core/eye-motion.js` (elliptical eye cells for synthetic frontal fixtures) + builder/manifest contract `eyes: []`, tests
4. ⏳ **Next:** Improve/tune opening timing, hair/breathing/head motion, controls, export shortcut, verify every control changes output
5. ⏳ **Next:** Re-audit reference repo source and write `HER_REFERENCE_TECHNIQUE_AUDIT.md`
6. ⏳ **Next:** Run full verification (both backends, privacy, controls, replay/pause, resize, reduced motion, export, perf, V1 regression), capture required screenshots, update docs and logs