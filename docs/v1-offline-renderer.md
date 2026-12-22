# HER — A Living LED Portrait

An animated, white-on-black LED particle portrait built from a single photograph.
Thousands of small circular dots assemble out of the photo, settle into a living
portrait with subtle hair and head motion, and flow seamlessly back into the
original photograph for a perfect 8-second loop.

| | |
|---|---|
| **Deliverable** | `output/her_led_portrait_final.mp4` — 1080×1920, 30 fps, 8.000 s, H.264 / yuv420p, 240 frames |
| **Stills** | `output/previews/frame_*.png` (stages A–D) and `output/previews/contact_sheet.png` |
| **Source photograph** | `assets/source/HER.jpeg` (replaceable via `config/default.json → source_image`) |

## Animation sequence

| Stage | Time | What happens |
|---|---|---|
| **A — Original photograph** | 0.0–1.2 s | Photo fades up from black (0–0.6 s) and holds, whole composition preserved (letterboxed on pure black). |
| **B — LED transformation** | 1.2–3.0 s | ~10,100 glowing dots fly in from a soft outward burst, staggered per dot with smoothstep easing, while the photo cross-fades out. |
| **C — Living portrait** | 3.0–6.3 s | Dots hold the portrait; a gentle periodic head sway/bob, a travelling wave down the hair (faster toward the tips), and fine per-dot shimmer. |
| **D — Seamless loop** | 6.3–8.0 s | Dots cross-fade back to the photograph, which fades to black by 8.0 s — the same black frame as t = 0, so the loop wraps with no jump. |

All motion functions are integer-cycle sinusoids of the loop phase, so frame 240
equals frame 0 by construction.

## Project structure

```
HER/
├── assets/source/HER.jpeg        # source photograph
├── config/default.json           # every tunable parameter
├── output/
│   ├── her_led_portrait_final.mp4
│   └── previews/                 # stills at key times + contact sheet
├── src/
│   ├── config.py                 # 10. configuration loading + validation
│   ├── main.py                   # CLI entry point / self-check
│   ├── core/
│   │   ├── image_loader.py       # 1. photo load, EXIF, fit, CLAHE luminance
│   │   ├── segmentation.py       # 2. subject mask (rembg u2netp + flower refinement + OpenCV fallback)
│   │   ├── particles.py          # 3. jittered-grid particle generation, tone mapping, hair weights
│   │   ├── motion.py             # 5/6. periodic head warp, hair wave, shimmer
│   │   └── timeline.py           # 8. stage weights, smoothstep cross-fades
│   ├── effects/glow.py           # 7. restrained additive bloom (optional cv2.cuda, CPU fallback)
│   └── rendering/
│       ├── renderer.py           # 4. sub-pixel antialiased dot splatting + frame compositing
│       ├── preview.py            # PNG stills, optional live pygame playback
│       └── video.py              # 9. raw RGB streaming into FFmpeg
├── tests/                        # config, particles, timeline, renderer, integration + video export
├── requirements.txt
└── README.md
```

## Setup

Tested on Windows 11, Python 3.13, NVIDIA RTX 4060 Laptop (8 GB), FFmpeg 8.1.

```powershell
cd D:\HER
py -3.13 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

- **FFmpeg** must be on `PATH` (used for H.264 encoding). If missing, the app stops with a clear message before rendering.
- **rembg** downloads its small `u2netp` model (~4.4 MB) to `~/.rembg/models` on first use.
  If the download is unavailable or rembg is not installed, segmentation silently
  falls back to OpenCV GrabCut / colour-distance segmentation.
  Force the classical path with `"segmentation": { "method": "classical" }`.

## Usage

```powershell
# Full run: previews + self-check + MP4 (≈35 s on the RTX 4060 laptop, CPU rendering)
.\.venv\Scripts\python.exe -m src.main --mode all

# Stills only / video only / loop check only
.\.venv\Scripts\python.exe -m src.main --mode previews
.\.venv\Scripts\python.exe -m src.main --mode video
.\.venv\Scripts\python.exe -m src.main --mode check

# Optional live pygame window (loops the animation in real time)
.\.venv\Scripts\python.exe -m src.main --mode live

# Use another photograph or override canvas size / duration
.\.venv\Scripts\python.exe -m src.main --source path\to\photo.jpg --width 1080 --height 1920
```

From VS Code, open the `HER` folder, select `.venv\Scripts\python.exe` as the
interpreter, and run `python -m src.main --mode all` in the terminal.

## How it works

1. **Loading & fit** — EXIF-corrected photo is fitted to the canvas. `fit: "contain"`
   letterboxes the whole image on black (used for the square-ish `HER.jpeg` so no
   hair or shoulder is cropped); `fit: "cover"` centre-crops. A CLAHE pass on the
   luminance channel (used only for dot brightness, never shown on screen) recovers
   hair-strand and face detail from the underexposed source.
2. **Segmentation** — rembg `u2netp` produces a clean silhouette of the subject
   on the busy palm-leaf background; the largest component is kept, and bright
   cream/white pixels touching the silhouette (the jasmine flowers) are added
   back so the accessory is preserved. Mask is eroded 1 px and feathered 2 px.
3. **Particles** — a jittered grid (7 px spacing, 20 % jitter) is sampled inside
   the mask (≈10,100 dots at 1080×1920). Each dot's brightness comes from the
   subject's own luminance percentiles (floor 0.18, gamma 0.8); radius scales
   with brightness (1.6–3.3 px). Hair is weighted by darkness and cool tone
   (blue-black: `B ≥ R`), so skin/kurta/flowers are excluded from hair motion.
4. **Rendering** — dots are splatted at sub-pixel positions with bilinear
   interpolation and one of six pre-built antialiased disc kernels (no integer
   stepping), summed additively, bloomed with a small Gaussian (σ 3.5,
   strength 0.5), then composited over the photo layer and clipped.
5. **Motion** — head pivot comes from Haar face detection with a silhouette
   fallback (head top 35 % of the subject). Displacement = small periodic
   yaw/roll/bob weighted by Gaussian proximity to the head, plus a travelling
   sine wave along the hair, amplitude growing toward the tips. Shimmer is a
   per-dot phase-offset sine on brightness.
6. **Timeline** — smoothstep cross-fades between photo and particle alpha,
   assembly progress, and return; all stages are contiguous and validated at load.

## Configuration (`config/default.json`)

| Key | Meaning |
|---|---|
| `source_image` | Path to the source photo (relative to project root). |
| `output.width/height/fps/duration_seconds` | Canvas and timing (default 1080×1920, 30 fps, 8 s). |
| `output.fit` | `contain` (letterbox on black) or `cover` (crop). |
| `output.video_file`, `output.preview_dir`, `output.preview_times` | Output paths and preview timestamps. |
| `particles.spacing`, `jitter`, `seed` | Dot density, organic irregularity, determinism. |
| `particles.min_radius`, `max_radius` | Dot size range in pixels. |
| `particles.intensity_floor`, `intensity_gamma`, `auto_levels` | Brightness curve for dots. |
| `particles.local_contrast`, `local_contrast_tiles` | CLAHE strength / tiles (0 disables). |
| `segmentation.method` | `auto` (rembg → OpenCV fallback), `rembg`, or `classical`. |
| `segmentation.min_coverage/max_coverage`, `erode_pixels`, `feather_pixels`, `rect_margin` | Mask sanity checks and cleanup. |
| `motion.enabled`, `cycles_per_loop` | Motion master switch and loop periodicity (integer). |
| `motion.yaw_px`, `roll_degrees`, `bob_px` | Subtle head/subject sway in pixels/degrees. |
| `motion.hair_amplitude_px`, `hair_cycles`, `hair_wavelength_px` | Hair wave size, cycles per loop, wavelength down the hair. |
| `motion.shimmer_amplitude`, `shimmer_cycles` | Per-dot brightness breathing. |
| `effects.glow_sigma`, `glow_strength`, `dot_strength`, `kernel_size`, `radius_buckets` | Bloom and dot kernel settings. |
| `effects.use_cuda_if_available` | Try `cv2.cuda` Gaussian blur when OpenCV is built with CUDA; otherwise CPU. |
| `timeline.*` | Stage boundaries in seconds; validated to be contiguous and end at `duration_seconds`. |
| `quality.ffmpeg_preset`, `ffmpeg_crf` | libx264 encoding quality (default medium / CRF 18). |

## Tests

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

12 tests: config validation and path resolution, deterministic particle
generation within mask/radius bounds, timeline stage continuity and loop
boundaries, renderer output shape and identical first/last frame, periodicity of
motion, splatting at canvas edges, segmentation on a synthetic image, and a real
end-to-end MP4 export verified with `ffprobe`.

QA of the final MP4 (verified): H.264, 1080×1920, 30 fps, 240 frames, 8.000 s,
first frame mean 0.00 / last frame mean 0.55 (255 scale), wrap difference 0.55,
and a smooth frame-difference curve through the assembly burst (no single-frame
spikes).

## Performance

- Full render (previews + self-check + 240 frames + encode): **~35 s** on the
  RTX 4060 laptop, all CPU-side NumPy/OpenCV work; decode/output is fast.
- The pip OpenCV wheel is not compiled with CUDA, so the optional `cv2.cuda`
  bloom path falls back to the CPU path on this machine. The code tries CUDA
  first when available.
- Peak memory is modest (~a few hundred MB); rendering is frame-by-frame and
  streamed straight to FFmpeg (no frame buffering on disk).

## Known limitations

- **2.5D only.** A single photograph contains no side/back information; the
  motion is a few-pixel local warp and hair wave of the existing 2D portrait —
  no fabricated new viewpoint or genuine 3D rotation.
- **Hair motion is procedural**, driven by colour-based hair weights and a
  travelling wave, not strand-accurate optical flow. It is deliberately gentle
  (≈2 px) so the silhouette stays stable.
- **Segmentation depends on rembg/u2netp** for the cleanest cut-out on busy
  backgrounds like this palm grove. The classical fallback is rougher. The
  jasmine accessory is recovered by a colour heuristic and may include tiny
  stray creamy pixels near the hair edge.
- **Contain fit leaves black bars** above and below the 1080×1130 photo area on
  the 1080×1920 canvas; this preserves the full square-ish composition instead of
  cropping hair or shoulders.
- **OpenCV CUDA** is only used if the installed OpenCV build provides it; the
  default pip wheel is CPU-only.

## Ideas for future improvement

- ONNX Runtime GPU / DirectML execution provider for rembg on CUDA.
- Optical-flow-guided hair strand motion (RAFT / DIS) blended with the procedural wave.
- SAM 2 or fine-tuned salient-object model with explicit accessory (flower) class.
- Higher-order glow (separable bloom with artistic flare controls) and per-dot
  colour temperature control (currently pure white).
- Optional background leaf particles at low intensity for depth, if desired.
