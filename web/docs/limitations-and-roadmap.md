# Limitations and roadmap

## Limitations

**Motion and image**

- **2.5D only.** A single back-view photograph has no depth. Breathing, head
  movement and hair sway are procedural warps of the same 2D portrait; there
  is no true 3D rotation or invented viewpoint.
- **Hair motion is procedural**, not strand-tracked from the photo: travelling
  waves with per-particle phases and gusts, tuned to stay subtle (≤ ~0.75% of
  portrait height at 1×) so the silhouette remains stable.
- **Eye blink and gaze are intentionally absent.** The blueprint records
  `eyes.visible: false` because the source is a back view. No blink logic
  exists to enable later without a front-facing blueprint.
- **The jasmine garland follows the hair by a shared gentle sway** plus the
  parent displacement; individual petals do not flutter independently.

**Blueprint pipeline**

- The blueprint is specific to the bundled photograph. Segmentation uses
  rembg `u2netp`; the cream/flower heuristic, hair colour thresholds, head
  pivot and accessory bbox are tuned for this palm-grove back-view scene. Other
  photos need re-tuning and a rebuild (`--source`), and the runtime quotas/curve
  assume a similar subject scale.
- If rembg is missing the builder falls back to V1 classical segmentation;
  that path is rougher and the accessory/hair math was not tuned for it.
- Rebuilding under different rembg/onnxruntime versions may change mask pixels
  and invalidate the reference hashes; rebuild `manifest.json` and `fields.bin`
  together.
- The blueprint (luminance + silhouette labels) is private derived data, not
  anonymized data. It is git-ignored and served only to localhost.

**Runtime and browser support**

- **WebGL2** is required for the intended look (bloom + crisp LED profile).
  Without it the app falls back to Canvas 2D (`?renderer=canvas2d`), verified
  in Chrome, with a single radial-gradient glow and no bloom pass.
- **Export** relies on `MediaRecorder` and `canvas.captureStream`. Chrome
  produced an H.264 MP4 (variable frame rate, ≈19 fps for a 1440×900 canvas in
  headless mode, ~10 s clip → 6 MB). Firefox/Safari support for canvas MP4
  recording varies and may yield WebM or nothing; the WebM branch is
  unit-tested but was not observed in this Chrome. Export runs in real time,
  so a heavily throttled background tab records fewer frames — keep the tab
  visible.
- **Performance** was measured in headless Chrome on one laptop (see
  [performance.md](performance.md)). No physical phone, tablet, Safari or
  Firefox GPU runs were performed; mobile layout was verified in a 390×844
  device-emulated Chrome context at DPR 2.
- **DPR is capped at 2**, so 3× phones render slightly softer than native.
- **Reduced motion** damps living motion to 0.55× rather than freezing it; the
  opening formation still plays. Use Pause for a still frame.
- **Single photo, single blueprint.** There is no in-browser photo picker or
  upload, by design (the photo must never enter the browser). Changing the
  photo means rebuilding offline.
- **Settings** persist only in this browser's `localStorage`; there are no
  profiles, presets export, or URL-encoded state.
- **Server**: static local file server with no auth/TLS; intended strictly
  for `127.0.0.1`.
- **Accessibility**: keyboard shortcuts, focus management and ARIA live
  status are present, but the portrait is a purely visual canvas with no
  textual description of the subject.

## Roadmap

Near term (low risk, locally verifiable)

- Export options: clip duration (one formation + loop), resolution scale and
  frame-rate cap via `MediaRecorder` video constraints, optional WebCodecs
  path for exact frame timing.
- More look controls: bloom radius, LED dot softness, colour temperature
  (warm/cool white) and background vignette off by default.
- Preset profiles (e.g. "Gallery quiet", "Full bloom") stored per browser.
- `?profile=` / `?time=` query parameters for reproducible reviews and
  screenshot comparisons.
- Additional unit/e2e coverage on Firefox and WebKit via Playwright.

Medium term

- Blueprint v3 with automatic per-photo tuning: locate hair/accessory/regions
  from segmentation classes instead of this scene's colour rules, and
  validate region coverage before writing the manifest.
- Optical-flow-guided hair forces computed offline and stored as a small
  per-region motion basis to complement the procedural breeze.
- Optional screensaver / idle mode with slower clock and auto-rotation to the
  next blueprint.
- Make the prototype page (`prototype.html`) a dedicated look-dev comparison
  view with side-by-side parameter presets.

Longer term / exploratory

- Depth from a monocular depth model to give the 2.5D head motion real
  parallax layers.
- Strand-level hair rendering as animated line segments rather than dots.
- A tiny offline packager that starts the server and opens the browser in one
  double-click for non-technical users.
