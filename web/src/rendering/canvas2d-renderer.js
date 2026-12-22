// Canvas 2D fallback renderer (?renderer=canvas2d). Same motion buffer and
// additive white LED look; single-pass glow sprite instead of the WebGL bloom.
import { portraitFit, ledPointPx } from "./layout.js";

function makeGlowSprite() {
  const size = 64;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  // Matches the WebGL LED die: solid round core to ~0.80, antialiased edge to
  // ~0.95, then a faint skirt that the glow control scales.
  g.addColorStop(0.0, "rgba(255,255,255,1)");
  g.addColorStop(0.50, "rgba(252,253,255,1)");
  g.addColorStop(0.80, "rgba(246,250,255,0.98)");
  g.addColorStop(0.88, "rgba(240,247,255,0.6)");
  g.addColorStop(0.93, "rgba(232,243,255,0.2)");
  g.addColorStop(0.97, "rgba(226,240,255,0.06)");
  g.addColorStop(1.0, "rgba(220,238,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export class Canvas2DRenderer {
  static isSupported() {
    try {
      return Boolean(document.createElement("canvas").getContext("2d"));
    } catch {
      return false;
    }
  }

  constructor(canvas) {
    this.name = "canvas2d";
    this.bloom = false;
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    if (!this.ctx) throw new Error("Canvas 2D is not available in this browser.");
    this.cssW = 1;
    this.cssH = 1;
    this.dpr = 1;
    this.aspect = 1;
    this.sprite = makeGlowSprite();
  }

  resize(cssW, cssH, dpr, aspect = this.aspect) {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.aspect = aspect;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  render(data, count, opts = {}) {
    const ctx = this.ctx;
    const { cssW: W, cssH: H } = this;
    const glow = opts.glow ?? 1;
    const size = opts.particleSize ?? 1;
    const exposure = opts.exposure ?? 1;
    const bloom = Math.max(0, opts.bloom ?? 1);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);

    const fit = portraitFit(W, H, this.aspect);
    const fitW = fit.fitW;
    const fitH = fit.fitH;
    const ox = fit.ox;
    const oy = fit.oy;
    const basePx = ledPointPx(fitH, count, size);
    const glowGain = (1.06 + 0.08 * glow) * bloom;
    const sprite = this.sprite;

    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < count; i++) {
      const o = i * 4;
      const inten = data[o + 2] * exposure;
      if (inten <= 0.003) continue;
      const u = data[o];
      const v = data[o + 1];
      const x = ox + u * fitW;
      const y = oy + v * fitH;
      const d = basePx * data[o + 3] * (0.86 + 0.24 * Math.min(inten, 1.2));
      const half = d * 0.5;
      ctx.globalAlpha = Math.min(1, inten * glowGain);
      ctx.drawImage(sprite, x - half, y - half, d, d);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }

  dispose() {
    this.sprite = null;
  }
}
