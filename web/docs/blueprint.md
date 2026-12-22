# Portrait blueprint

The blueprint is the only thing the web app ever knows about the photograph:
a small set of numeric fields produced offline by `tools/build_blueprint.py`.
It lives in `web/assets/portrait/` and is git-ignored because it is derived
from a private photo.

## Rebuild

From `D:\HER\web` (needs the V1 Python environment with `requirements.txt`):

```powershell
npm run build:blueprint
# = ..\.venv\Scripts\python.exe ..\tools\build_blueprint.py --debug-dir ..\output\v2\blueprint_debug
```

Or from the repository root:

```powershell
.\.venv\Scripts\python.exe tools\build_blueprint.py
```

Options (`python tools/build_blueprint.py --help`):

| Option | Default | Meaning |
|---|---|---|
| `--source` | `assets/source/HER.jpeg` | Local source photograph (EXIF orientation applied). |
| `--config` | `config/default.json` | V1 config (segmentation/tone/seed settings are read from it). |
| `--out-dir` | `web/assets/portrait` | Where `manifest.json` + `fields.bin` are written. |
| `--field-scale` | `2` | Downsample factor from source pixels (816×854 → 408×427). Must be ≥ 1. |
| `--seed` | `particles.seed` (`20261221`) | Blueprint seed; the browser uses it for deterministic particle sampling. |
| `--debug-dir` | none | Optional dir for inspection PNGs (`source_regions.png`, `field_*.png`). |

On first use rembg downloads its `u2netp` model (~4.4 MB) to the user model
cache. If rembg is unavailable the builder falls back to V1's classical
segmentation (`method` changes accordingly in the manifest — note that the
current accessory/hair heuristics were tuned with `rembg-u2netp`).

Expected output for the bundled photograph:

```text
Source 816x854  sha256 7f8ca15b614932ee…  method rembg-u2netp
Field 408x427  871,080 bytes  sha256 a5d311495b3753b8…
Regions: background=91292, hair=50227, skin=3356, clothing=27003, accessory=2338, other=0
Hair y span 0.108..1.000  accessory bbox [0.625, 0.2951, 0.8088, 0.4754]  head pivot {'x': 0.587, 'y': 0.2635, 'span': 0.3466}
```

## What the builder computes

1. **Orientation and luminance.** `PIL.ImageOps.exif_transpose`, convert to RGB.
   CLAHE luminance (clip 2.2, 16 tiles in `config/default.json`) → uint8.
2. **Subject mask.** rembg `u2netp` raw mask thresholded at 0.5, largest
   component kept, minus rect-margin checks. The raw mask (not the eroded one)
   is used for hard fields.
3. **Jasmine garland (accessory).** Cream rule inside the subject: `v > 0.50`,
   `b > 0.32`, `|r−g| < 0.075`, `0 < r−b < 0.24`, `sat < 0.42`; morphologically
   closed (9 px), keep the largest component ≥ 200 px, plus any detached cream
   components ≥ 60 px within 8 px of the silhouette. This yields region 4 and
   its weight field.
4. **Hair weight.** Darkness `(0.36 − l) / 0.16` × coolness `(b − r + 0.05) /
   0.08`, zeroed on the garland; hair region where weight > 0.22. The hair
   top/bottom normalized y span and head pivot are recorded for the motion
   stage.
5. **Downsample.** All fields are box-downsampled by `field-scale` (2) to
   408×427. Mask is eroded 1 px and feathered 2 px for the final `mask`
   channel.
6. **Regions.** Per cell: `0 background`, `1 hair`, `2 skin`, `3 clothing`,
   `4 accessory`, `5 other` (majority/priority rules in the builder).
7. **Metadata.** Accessory bbox and centroid (normalized to the field),
   subject centroid and max radius from centroid, head pivot/bbox, hair span,
   region counts/fractions, segmentation rules, colour-tone rules, seed.
   `eyes.visible` is `false` with reason "eyes not visible in source pose" —
   the photo is a back view, so blink/gaze are intentionally absent.

## File format

`manifest.json` (UTF-8 JSON):

- `blueprint_version` `"2.0"`, `builder` name/version.
- `source`: `sha256`, `width`, `height`, `aspect`, `orientation_applied`, `bytes`.
- `field`: `width` 408, `height` 427, `scale` 2, `dtype` `uint8`,
  `layout` `planar`, `binary` `fields.bin`, `byte_length` 871080, `sha256`,
  and `channels` with offsets.
- `regions`: legend + per-region cell counts and fractions.
- `segmentation`: method and thresholds used (traceability).
- `seed`, `hair`, `accessory`, `head`, `subject`, `eyes`.

`fields.bin` — planar uint8, 5 × 174,216 bytes = 871,080 bytes:

| Offset | Bytes | Channel | Meaning |
|---|---|---|---|
| 0 | 174,216 | `luminance` | CLAHE luminance of the source (0–255) |
| 174,216 | 174,216 | `mask` | Feathered subject alpha, flowers included (0–255) |
| 348,432 | 174,216 | `hair` | Dark cool-tone hair weight, 0 on flowers (0–255) |
| 522,648 | 174,216 | `accessory` | Jasmine garland accessory weight (0–255) |
| 696,864 | 174,216 | `region` | Region label per cell (0–5) |

All offsets and the total length are validated again in the browser
(`core/blueprint.js`): wrong byte length, missing channels, out-of-range
offsets or a SHA-256 mismatch raise a clear error and the app shows the error
state instead of rendering garbage.

## Reproducibility

- The builder is deterministic: fixed seed, no randomness at build time. Two
  consecutive runs on the same machine produced byte-identical `fields.bin`
  and `manifest.json` (field SHA-256 `a5d311495b3753b8e454620f0b1209e70c6795a99d933a5d95f3efb7550d553f`,
  source SHA-256 `7f8ca15b614932eedff2e84fb8ff6126e4a4983807fcfafb1ba802b953811734`).
- The runtime is deterministic given blueprint + seed + density: particles
  are generated from `manifest.seed` (`20261221`) with `mulberry32` and
  integer hashes, not `Math.random`. Changing density rebuilds from the same
  seed, so the same profile always yields the same set (covered by unit tests).
- Cross-version note: `rembg`/`onnxruntime` model or library upgrades could
  change mask pixels and therefore hashes; the hashes above are the reference
  for this environment. The browser verifies `fields.bin` against the
  manifest it was shipped with, so rebuild both files together.

## Region census (408×427 = 174,216 cells)

| Region | Cells | Share |
|---|---|---|
| background | 91,292 | 52.40% |
| hair | 50,227 | 28.83% |
| skin | 3,356 | 1.93% |
| clothing | 27,003 | 15.50% |
| accessory (jasmine) | 2,338 | 1.34% |
| other | 0 | 0% |

At 11,000 particles the garland gets 605 particles (5.5% reserved quota),
hair ≈ 4,248, skin ≈ 635, clothing ≈ 5,511.

## Debug visuals

`npm run build:blueprint` also writes, when `--debug-dir` is given,
`output/v2/blueprint_debug/`: `source_regions.png` (photo-tinted region
overlay for human checking — private), `field_luminance.png`,
`field_mask.png`, `field_hair.png`, `field_accessory.png`, `field_regions.png`.
Never copy these into `web/`.
