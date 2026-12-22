# Performance

Measured by `npm run test:e2e` in headless Chrome on this machine, during the
steady "living" phase (animation clock 9.5 s, all motion at default 1×, 11,000
particles unless noted). Raw data: `output/v2/perf-report.json`.

## Environment

| | |
|---|---|
| Browser | Chrome 159.0.8154.110 (headless, system install, angle/WebGL2) |
| Renderer | ANGLE (Intel, Intel UHD Graphics, Direct3D11 vs_5_0 ps_5_0) |
| CPU / RAM | Intel Core i9-14900HX (32 logical cores) / 31.7 GB |
| OS | Windows 11 (Windows_NT 10.0.26300 x64) |
| Viewport | 1440×900 @ 1x (canvas 1440×900) |
| Method | Fresh density profile, clock jumped to 9.5 s, then 4 s of rAF frames sampled via `window.__herPerf` |

## Results

| Profile | Particles | Garland particles | rAF frames in 4 s | avgFps (wall) | JS work / frame | JS render / frame |
|---|---|---|---|---|---|---|
| Performance | 5,500 | 303 | 215 | 52.4 | 0.65 ms | 0.05 ms |
| Balanced (default) | 11,000 | 605 | 211 | 51.9 | 1.12 ms | 0.08 ms |
| High Detail | 18,000 | 990 | 200 | 50.3 | 1.80 ms | 0.07 ms |

`avgFps` is frames ÷ elapsed wall time; `frameMs` (`window.__herPerf.frameMs`)
is the average JS cost per animation frame (motion simulation + render call
submission); `renderMs` is the renderer submission time alone.

## Reading these numbers honestly

- Headless Chrome under automation does not present at a reliable 60 Hz; the
  ~50–52 fps wall rate reflects the headless compositor/vsync, not the app
  missing its budget. The JS work per frame (0.65–1.8 ms for 5.5k–18k
  particles) is the meaningful CPU number and is well inside a 16.7 ms frame.
- The GPU cost (additive point sprites at device resolution + quarter-res
  bloom) is asynchronous and is not captured by `renderMs`. These numbers are
  relative guidance between profiles, not a GPU benchmark.
- Raising density raises CPU work roughly linearly (0.65 → 1.12 → 1.8 ms);
  rendering is GPU-bound and stayed at ~50 fps across all three profiles at
  1440×900 even on the integrated Intel UHD GPU of this laptop.
- Mobile DPR is capped at 2, so a 390×844 @2x phone renders a 780×1688
  backing store (1.3 Mpx, comparable to 1440×900 @1x at 1.3 Mpx).
- Export recording adds `MediaRecorder` encoding on top of the live loop; it
  ran 10 s smoothly in the e2e run on the same machine (see
  [verification.md](verification.md)).

## Reproduce

```powershell
cd D:\HER\web
npm run test:e2e
Get-Content ..\output\v2\perf-report.json
```

The report is overwritten on each run, together with
`output/v2/e2e-report.json` (31 checks) and the exported clip under
`output/v2/export/`.
