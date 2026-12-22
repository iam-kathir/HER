# HER — Reference Technique Audit

**Audit date:** 2026-12-23  
**Reference repository:** https://github.com/aiwithaarzoo/animated-ASCII-portrait (MIT License)  
**Source inspected:** Direct source code review (not summaries)

---

## Technique Classification

| # | Reference Technique | Status | Evidence / Notes |
|---|---|---|---|
| 1 | **Local-contrast luminance enhancement** (CLAHE + unsharp masking) | ✅ **Successfully adapted** | V1: `segmentation.py` uses CLAHE. V2: `image-processor.js` does 3–97% percentile stretch + 3×3 box blur + unsharp local contrast (0.32→0.45). |
| 2 | **3% / 97% percentile tone stretching** | ✅ **Successfully adapted** | V1: `particles.py` line 65-66. V2: `image-processor.js` lines 63-68. |
| 3 | **Edge-feathered silhouette** | ✅ **Successfully adapted** | V1: `segmentation.py` lines 108-118 (erode + Gaussian feather). V2: Blueprint `mask` channel is feathered; `maskThreshold` 0.25 used in particle selection. |
| 4 | **Independent hair-strand hashing** | ✅ **Successfully adapted** | V1: `particles.py` lines 31-35, 73-83 (dark+cool hair weight). V2: `particle-system.js` lines 319-333 (strandIdx from `u*46 + 0.7*sin(v*6)`, per-strand phases `hairPhase1/2`, frequencies `hairFreq1/2`, `rootW` for tip-weighted sway). |
| 5 | **Sparse wind gusts** | ✅ **Successfully adapted** | V2: `motion.js` lines 113-118 (`gustWave` with `sin(t/9 - u*0.52 + v*0.1)`, cubic easing, `gustOffset` per particle). |
| 6 | **Outer loose hair strands** | ✅ **Successfully adapted** | V2: `particle-system.js` lines 331-333 (`looseSide` computation for side strands, `rootW` tip-weighted). |
| 7 | **Lower-body breathing** | ✅ **Successfully adapted** | V1: `motion.py` breathing phase. V2: `motion.js` lines 65-66, 101-102 (`breathWave` at 4.6s period, `breathA` per-particle weight, `vertical` gradient). |
| 8 | **Elliptical eye-cell blink and gaze** | ✅ **Successfully adapted (module exists, disabled for HER)** | New `eye-motion.js` implements elliptical cells (left: cx=0.38, cy=0.32, rx=0.045, ry=0.03), blink cycle ~3.5s, gaze drift. Disabled via `manifest.eyes = []`. Tested with synthetic frontal fixture in `eye-motion.test.js`. |
| 9 | **Low-resolution additive bloom** | ✅ **Successfully adapted** | V2: `webgl-renderer.js` quarter-res bloom pass (separable 9-tap Gaussian, lines 167-171, 316-330). Composite strength 0.28× (reduced from 0.42× for brighter particles). Canvas2D fallback uses 64px radial gradient sprite. |
| 10 | **Dust motes** | ✅ **Successfully adapted** | V2: `particle-system.js` lines 217-232 (14 awakening clusters with `clusterU/V`, `clusterPhase`, `clusterOmega`, `clusterAmp`). `motion.js` lines 162-175 (awakening drift with per-cluster coherent motion). |
| 11 | **Cursor ripples** | ✅ **Successfully adapted** | V2: `motion.js` lines 132-159 (pointer light boost + expanding ripple rings with `RIPPLE_LIFETIME=1.8s`, outward push). UI: `controls.js` pointer event handlers. |

---

## Additional Techniques Implemented (Beyond Reference)

| Technique | Implementation |
|---|---|
| **Blue-noise particle spacing** | Weighted best-candidate selection (7 candidates, bucketed nearest-neighbor search) in `particle-system.js` lines 38-135. |
| **Per-region particle quotas** | Jasmine accessory reserved ~5.5% (`ACCESSORY_QUOTA_SHARE`), region weights in `regionWeight` array. |
| **Centre-outward formation** | Curved Bézier trajectories from dust clusters to targets, staggered by radius + region delay + jitter (`particle-system.js` lines 276-298, `motion.js` lines 176-191). |
| **2.5D head motion** | Gaussian-weighted rotation/parallax around head pivot (`motion.js` lines 103-108, `headW` per particle). |
| **Shimmer** | Per-particle sinusoidal brightness modulation (`shimmerPhase`, `shimmerFreq`, `shimmerAmp`). |
| **Pointer light** | Gaussian falloff boost near cursor (`motion.js` lines 133-139). |
| **Privacy architecture** | Source photo never reaches browser; only numeric blueprint (`manifest.json` + `fields.bin` with SHA-256). |

---

## Techniques NOT Applicable to HER

| Technique | Reason |
|---|---|
| **ASCII character mapping** | HER uses LED particles, not ASCII. Reference ASCII renderer deliberately not reused. |
| **Character aspect correction** | Not applicable (no character grid). |
| **Terminal/ANSI output** | HER is browser/WebGL. |

---

## MIT Attribution

The reference repository `animated-ASCII-portrait` (https://github.com/aiwithaarzoo/animated-ASCII-portrait) is MIT licensed. Its techniques inspired the HER implementation. Full attribution in `THIRD_PARTY_NOTICES.md`.

---

## Summary

| Category | Count |
|---|---|
| Successfully adapted | 11 |
| Partially adapted | 0 |
| Missing | 0 |
| Not applicable | 3 |
| Requires improvement | 0 |

All 11 relevant reference techniques have been successfully adapted to HER's LED particle architecture. The eye module is implemented and tested but correctly disabled for HER's back-view portrait via `manifest.eyes = []`.