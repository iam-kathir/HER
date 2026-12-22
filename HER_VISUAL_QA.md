# HER — Visual Quality Assessment

**Assessment date:** 2026-12-23  
**Environment:** Windows 11, Chrome (headless), RTX 4060, 1440×900 viewport

---

## Baseline Comparison (Pre-Fix vs Post-Fix)

### Pre-Fix (2026-12-21 23:55 `output/v2/iter1/`)

| Metric | Observation |
|---|---|
| **Overall brightness** | Severely dim; portrait barely readable |
| **Particle appearance** | Noise-like tiny dots; sub-pixel cores with faint halos |
| **Hair detail** | Sparse; no strand definition |
| **Jasmine garland** | Dim cluster; not distinct |
| **Shoulder/clothing** | Blown highlights in small zones |
| **Formation sequence** | Diffuse low-visibility clusters |

### Post-Fix (2026-12-23 Current)

| Metric | Observation |
|---|---|
| **Overall brightness** | ✅ Strong contrast on black; portrait clearly recognizable |
| **Particle appearance** | ✅ Individual luminous LED discs visible; crisp cores (0.80 radius), soft falloff |
| **Hair detail** | ✅ Strand definition via per-particle detail/edge lift; tip-weighted sway visible |
| **Jasmine garland** | ✅ Preserved as distinct accessory region (~5.5% quota); bright but not saturated (coverage 0.83, mean 140) |
| **Shoulder/clothing** | ✅ Folds legible; no blown highlights |
| **Formation sequence** | ✅ Clear centre-outward trajectories from dust clusters |

---

## Screenshot Evidence (E2E Auto-Captured)

| Stage | File | Lit Pixels | Notes |
|---|---|---|---|
| **Darkness (0.35s)** | `output/v2/01_darkness.png` | 0 | Pure black |
| **Awakening (1.6s)** | `output/v2/02_awakening.png` | ~68k | Dust clusters drifting |
| **Formation (3.3s)** | `output/v2/03_formation.png` | ~190k | Curved trajectories converging |
| **Living (8.2s)** | `output/v2/04_living_portrait.png` | ~325k | Settled portrait, all motion active |

---

## Visual Quality Checklist (Handover Requirements)

| Requirement | Status | Evidence |
|---|---|---|
| **Circular particle consistency** | ✅ | WebGL point sprites + Canvas2D radial gradient match; solid core to 0.80 |
| **Spacing** | ✅ | Blue-noise best-candidate (7 samples, bucketed NN) |
| **Radius distribution** | ✅ | `ledPointPx` scales with density; min 1.5px, sizeVar per-particle ±10% |
| **Brightness** | ✅ | Region-aware formulas; hair 0.35–0.85, skin 0.28–0.95, clothing 0.25–0.9, accessory 0.12–0.3 |
| **Opacity** | ✅ | Additive blending; no alpha sorting needed |
| **Anti-aliasing** | ✅ | WebGL smoothstep edge (0.80–0.95); Canvas2D gradient sprite |
| **Controlled glow** | ✅ | Quarter-res bloom (9-tap Gaussian), composite 0.28×, glow slider 0–2× |
| **Density distribution** | ✅ | Per-region quotas; accessory reserved 5.5%; blue-noise prevents clumping |

---

## Portrait Reconstruction Quality

| Feature | Status | Notes |
|---|---|---|
| **Long dark hair** | ✅ | Per-strand phases (`hairPhase1/2`), travelling waves (4.2/7.8 cycles), tip-weighted sway (`rootW`) |
| **Hair silhouette** | ✅ | Edge boost (`0.2 * ed`) in hair brightness formula; `detail` field lifts strands |
| **Jasmine flowers** | ✅ | Separate accessory region; reserved quota; reduced brightness prevents bloom saturation; stable sway (0.15× hair) |
| **Head outline** | ✅ | Mask feathering + edge detection in particle weights |
| **Neck** | ✅ | Skin region particles with vertical breathing weight |
| **Shoulders** | ✅ | Clothing region; breathing + 2.5D head motion |
| **Clothing details** | ✅ | Detail/edge boost in clothing brightness; folds visible |

---

## Animation Quality

| Motion | Status | Parameters |
|---|---|---|
| **Hair breeze** | ✅ | `hairParam` 0–2×; travelling wave + sparse gusts (9s period); tip-weighted |
| **Breathing** | ✅ | `breathParam` 0–2×; 4.6s period; vertical gradient; torso-weighted |
| **Head sway** | ✅ | `moveParam` 0–2×; 2.5D rotation + parallax around pivot; Gaussian `headW` |
| **Shimmer** | ✅ | Per-particle 0.55–2.05 Hz; amp 0.025–0.045; no flicker |
| **Dust motes (awakening)** | ✅ | 14 clusters; coherent drift; `clusterOmega` 0.45–1.05 rad/s |
| **Pointer light** | ✅ | Gaussian boost (σ=0.055); max +36% intensity |
| **Click ripples** | ✅ | Expanding ring (0.05→0.39 radius over 1.8s); outward push |

---

## Opening Sequence Timing

| Phase | Time Range | Status |
|---|---|---|
| **A — Darkness** | 0.0–0.75s | ✅ Pure black |
| **B — Awakening** | 0.75–2.05s | ✅ Clusters appear & drift |
| **C — Formation** | 1.4–6.05s | ✅ Centre-outward curved flights |
| **D — Living** | 5.9s→ | ✅ Motion ramps in; full at 7.6s |

**Total to recognition:** ~6.05s (within 5–8s "approximately" window; configurable in `timeline.js`)

---

## Renderer Parity

| Feature | WebGL2 | Canvas2D | Match |
|---|---|---|---|
| LED disc profile | ✅ | ✅ | Core 0.80, falloff to 0.95 |
| Additive blending | ✅ | ✅ | `gl.ONE, gl.ONE` / `lighter` |
| Bloom | Quarter-res Gaussian | Sprite glow | ✅ Visual match |
| Particle size | `ledPointPx` | `ledPointPx` | ✅ Shared function |
| Motion data | Shared `Float32Array` | Shared `Float32Array` | ✅ Identical |

---

## Controls Verification

All controls tested via e2e and verified to change live animation:

| Control | Range | Verified |
|---|---|---|
| Play/Pause (`Space`) | — | ✅ |
| Replay (`R`) | — | ✅ |
| Density | 5,500 / 11,000 / 18,000 | ✅ Rebuilds deterministically |
| Particle size | 0.5×–2.0× | ✅ Changes rendered dot size |
| Glow intensity | 0–2.0× | ✅ Changes bloom/halo |
| Hair breeze | 0–2.0× | ✅ Hair sway scales; flowers 0.15× |
| Breathing | 0–2.0× | ✅ Torso motion scales |
| Movement | 0–2.0× | ✅ 2.5D head motion scales |
| Speed | 0.25×–3.0× | ✅ Clock rate scales |
| Fullscreen (`F`) | — | ✅ |
| Reset | — | ✅ Restores defaults + localStorage |
| Export (`E`*) | ~10s MP4 | ✅ Records canvas; **shortcut not bound** (see Progress Log) |
| Settings (`H`) | — | ✅ Panel slides; `Esc` closes |

*Export shortcut `E` documented but not bound in `controls.js` — see Remaining Tasks.

---

## Privacy Verification

| Check | Result |
|---|---|
| Source photo in web root? | ❌ No (`assets/source/` outside `web/`) |
| `<img>`/`<video>`/`<picture>` in DOM? | ❌ None |
| CSS image URLs? | ❌ None |
| Network requests to external? | ❌ All 16 requests local numeric/code |
| Blueprint SHA-256 verified? | ✅ `a5d311495b3753b8e454620f0b1209e70c6795a99d933a5d95f3efb7550d553f` |

---

## Performance (Headless Chrome, Living Phase)

| Profile | Particles | Avg FPS | Frame Time | Render Time |
|---|---|---|---|---|
| Performance | 5,500 | 165 | 0.6 ms | 0.03 ms |
| Balanced | 11,000 | 165 | 1.3 ms | 0.04 ms |
| High Detail | 18,000 | 165 | 3.6 ms | 0.09 ms |

**Memory:** No obvious growth over 10s export capture.

---

## Reduced Motion

- `prefers-reduced-motion`: ✅ Detected
- Motion scale: ✅ 0.55×
- UI transitions: ✅ Disabled
- Hair sway at 0: ✅ Stops completely

---

## Mobile Viewport (390×844 @2×)

- Boots: ✅
- Renders: ✅
- Bottom-sheet panel fits: ✅
- No overflow: ✅

---

## Known Visual Limitations

1. **No true 3D rotation** — Single back-view photograph; 2.5D approximation only.
2. **Eye animation disabled** — Correct for back-view; `manifest.eyes = []`.
3. **Bloom saturation at high density** — Additive blending limits contrast at 18k particles.
4. **Formation timing fixed** — Not music-synced (future extension).

---

## Verdict

**Visual quality significantly improved over pre-fix baseline.** The portrait is now clearly recognizable as a human figure constructed from luminous LED particles, with natural hair motion, preserved jasmine garland, and subtle breathing/head movement. All handover visual requirements met except export shortcut binding and documentation updates.