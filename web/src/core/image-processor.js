// Turns raw blueprint channels into the tone field the particle stage samples.
// Runs in the browser: percentile tone stretch + local contrast (unsharp) on
// the blueprint's CLAHE luminance. Pure numeric fields — no image decoding.

function percentileFromHistogram(hist, total, q) {
  if (total <= 0) return 0;
  const target = total * q;
  let acc = 0;
  for (let i = 0; i < hist.length; i++) {
    acc += hist[i];
    if (acc >= target) return i;
  }
  return hist.length - 1;
}

function boxBlur(src, width, height, radius) {
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  const win = radius * 2 + 1;
  // horizontal
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let x = -radius; x <= radius; x++) sum += src[row + Math.min(width - 1, Math.max(0, x))];
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / win;
      const add = Math.min(width - 1, x + radius + 1);
      const sub = Math.max(0, x - radius);
      sum += src[row + add] - src[row + sub];
    }
  }
  // vertical
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let y = -radius; y <= radius; y++) sum += tmp[Math.min(height - 1, Math.max(0, y)) * width + x];
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / win;
      const add = Math.min(height - 1, y + radius + 1);
      const sub = Math.max(0, y - radius);
      sum += tmp[add * width + x] - tmp[sub * width + x];
    }
  }
  return out;
}

export function processPortrait(blueprint, options = {}) {
  const { width, height, channels } = blueprint;
  const n = width * height;
  const { luminance, mask, hair, accessory, region } = channels;

  const localContrast = options.localContrast ?? 0.45;
  const blurRadius = options.blurRadius ?? 3;
  const maskThreshold = options.maskThreshold ?? 0.25;

  const hist = new Uint32Array(256);
  let inside = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] > maskThreshold * 255) {
      hist[luminance[i]]++;
      inside++;
    }
  }
  let lo = percentileFromHistogram(hist, inside, 0.03);
  let hi = percentileFromHistogram(hist, inside, 0.97);
  if (hi - lo < 16) {
    lo = Math.max(0, lo - 8);
    hi = Math.min(255, hi + 8);
  }
  const inv = 1 / Math.max(1, hi - lo);

  const stretched = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = (luminance[i] - lo) * inv;
    stretched[i] = s < 0 ? 0 : s > 1 ? 1 : s;
  }

  // Luminance detail (high-pass of the stretched tone) is kept separately so
  // the particle stage can place and light LEDs along strands and outlines
  // without raising the overall exposure.
  const blurred = boxBlur(stretched, width, height, blurRadius);
  const detail = new Float32Array(n);
  const tone = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const d = stretched[i] - blurred[i];
    detail[i] = d;
    const t = localContrast > 0 ? stretched[i] + localContrast * d : stretched[i];
    tone[i] = t < 0 ? 0 : t > 1 ? 1 : t;
  }

  // Stats inside the mask, used for tuning and the performance report.
  let sum = 0;
  let count = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    if (mask[i] > maskThreshold * 255) {
      const t = tone[i];
      sum += t;
      count++;
      if (t > peak) peak = t;
    }
  }

  return {
    width,
    height,
    tone,
    detail,
    luminance,
    mask,
    hair,
    accessory,
    region,
    stats: {
      maskThreshold,
      percentileLow: lo,
      percentileHigh: hi,
      localContrast,
      insideCells: count,
      meanTone: count ? sum / count : 0,
      peakTone: peak,
    },
  };
}

export function sampleField(field, width, height, u, v) {
  const fx = Math.min(width - 1.001, Math.max(0, u * width - 0.5));
  const fy = Math.min(height - 1.001, Math.max(0, v * height - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  const i = y0 * width + x0;
  const a = field[i] * (1 - tx) + field[i + 1] * tx;
  const b = field[i + width] * (1 - tx) + field[i + width + 1] * tx;
  return a * (1 - ty) + b * ty;
}

export function sampleTone(portrait, u, v) {
  return sampleField(portrait.tone, portrait.width, portrait.height, u, v);
}

export function sampleDetail(portrait, u, v) {
  return portrait.detail ? sampleField(portrait.detail, portrait.width, portrait.height, u, v) : 0;
}
