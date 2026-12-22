// Deterministic particle generation from the numeric portrait blueprint.
// LED targets are picked with weighted blue-noise sampling: candidates are
// drawn by tonal/detail importance, but each new LED goes to the farthest of
// several candidates, which keeps spacing even and prevents random clumps.
// The jasmine accessory keeps its own reserved, tightly spaced selection.
import { DENSITY_PROFILES, TIMELINE } from "../animation/timeline.js";
import { sampleTone, sampleDetail, sampleField } from "../core/image-processor.js";

export const REGION = { background: 0, hair: 1, skin: 2, clothing: 3, accessory: 4, other: 5 };

export const ACCESSORY_QUOTA_SHARE = 0.055;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash01(a, b) {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  h = (h ^ (h >>> 15)) >>> 0;
  return h / 4294967296;
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const twoPi = Math.PI * 2;

// Weighted best-candidate (blue-noise) selection over field cells. Sampling K
// candidates by importance and taking the one farthest from every LED placed
// so far gives controlled spacing with gentle density variation. The grid
// hash only looks within a few cells: early on, "far" is all we need to know.
function selectCells(cells, weights, want, rng, width, height) {
  const n = cells.length;
  const out = new Int32Array(Math.max(0, want));
  if (want <= 0 || n === 0) return out;

  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + weights[i];
  const total = prefix[n];
  if (!(total > 0)) return out;
  const mean = total / n;

  const taken = new Uint8Array(n);
  const BUCKET = 3;
  const bw = Math.ceil(width / BUCKET);
  const bh = Math.ceil(height / BUCKET);
  const buckets = new Array(bw * bh);
  const K = 7;

  const pickIndex = () => {
    for (let tries = 0; tries < 12; tries++) {
      const target = rng() * total;
      let lo = 0;
      let hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (prefix[mid + 1] <= target) lo = mid + 1;
        else hi = mid;
      }
      const idx = Math.min(n - 1, lo);
      if (!taken[idx] && weights[idx] > 0) return idx;
    }
    const start = Math.floor(rng() * n);
    for (let k = 0; k < n; k++) {
      const idx = (start + k) % n;
      if (!taken[idx] && weights[idx] > 0) return idx;
    }
    return -1;
  };

  const nearestDist2 = (col, row) => {
    const gx = Math.floor(col / BUCKET);
    const gy = Math.floor(row / BUCKET);
    let best = Infinity;
    const y0 = Math.max(0, gy - 2);
    const y1 = Math.min(bh - 1, gy + 2);
    const x0 = Math.max(0, gx - 2);
    const x1 = Math.min(bw - 1, gx + 2);
    for (let by = y0; by <= y1; by++) {
      for (let bx = x0; bx <= x1; bx++) {
        const arr = buckets[by * bw + bx];
        if (!arr) continue;
        for (let k = 0; k < arr.length; k += 2) {
          const dx = col - arr[k];
          const dy = row - arr[k + 1];
          const d = dx * dx + dy * dy;
          if (d < best) best = d;
        }
      }
    }
    return Math.min(best, 49);
  };

  let chosen = 0;
  for (let step = 0; step < want; step++) {
    let bestIdx = -1;
    if (step === 0) {
      bestIdx = pickIndex();
    } else {
      let bestScore = -1;
      for (let k = 0; k < K; k++) {
        const idx = pickIndex();
        if (idx < 0) break;
        const cell = cells[idx];
        const col = cell % width;
        const row = (cell - col) / width;
        const d2 = nearestDist2(col, row);
        const wNorm = Math.min(2.2, weights[idx] / mean);
        const score = d2 * (0.82 + 0.26 * wNorm);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      }
    }
    if (bestIdx < 0) break;
    taken[bestIdx] = 1;
    const cell = cells[bestIdx];
    out[chosen++] = cell;
    const col = cell % width;
    const row = (cell - col) / width;
    const b = Math.floor(row / BUCKET) * bw + Math.floor(col / BUCKET);
    (buckets[b] ??= []).push(col, row);
  }
  // Exact counts matter for the density controls; only reachable when the
  // candidate pool is almost exhausted. Repeat a cell rather than drop an LED.
  while (chosen < want) out[chosen++] = cells[Math.floor(rng() * n)];
  return out;
}

export function generateParticles(portrait, manifest, options = {}) {
  const count = Math.max(1, Math.floor(options.count ?? DENSITY_PROFILES.balanced.count));
  const seed = (options.seed ?? manifest.seed ?? 20261221) >>> 0;
  const rng = mulberry32(seed ^ 0x51ed270b);
  const { width, height, tone, detail, luminance, mask, region, accessory } = portrait;
  const nCells = width * height;
  const aspect = manifest.source.aspect ?? 1;
  const cx = manifest.subject.centroid_norm.x;
  const cy = manifest.subject.centroid_norm.y;
  const maxRadius = Math.max(0.05, manifest.subject.max_radius_norm);
  const hairTop = manifest.hair?.top_norm ?? 0.1;
  const pivot = manifest.head.pivot_norm;
  const headSpan = Math.max(0.05, pivot.span);
  const maskThreshold = portrait.stats?.maskThreshold ?? 0.25;

  // ---- Candidate pools + cell priority -------------------------------------
  const edge = new Float32Array(nCells);
  const accCells = [];
  const accWeights = [];
  const otherCells = [];
  const otherWeights = [];
  const regionWeight = [0, 0.95, 1.28, 0.86, 1, 1];

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const i = row * width + col;
      const m = mask[i] / 255;
      if (m <= maskThreshold) continue;
      const t = tone[i];
      const dt = detail ? detail[i] : 0;
      const xl = col > 0 ? i - 1 : i;
      const xr = col < width - 1 ? i + 1 : i;
      const yu = row > 0 ? i - width : i;
      const yd = row < height - 1 ? i + width : i;
      const ed = clamp(Math.hypot(tone[xr] - tone[xl], tone[yd] - tone[yu]), 0, 1);
      edge[i] = ed;

      const reg = region[i];
      if (reg === REGION.accessory && accessory[i] > 0.3 * 255) {
        accCells.push(i);
        accWeights.push(0.72 + 0.56 * Math.pow(t, 0.8));
      } else {
        otherCells.push(i);
        const rw = regionWeight[reg] ?? 1;
        otherWeights.push(
          m * rw * (0.42 + 0.72 * Math.pow(t, 0.85) + 0.75 * Math.min(1, Math.abs(dt) * 2.2) + 0.55 * ed),
        );
      }
    }
  }

  const accQuota =
    accCells.length > 0 ? Math.min(count, Math.max(24, Math.round(count * ACCESSORY_QUOTA_SHARE))) : 0;
  const accSel = selectCells(accCells, accWeights, accQuota, rng, width, height);
  const otherSel = selectCells(otherCells, otherWeights, count - accQuota, rng, width, height);

  // ---- Typed-array particle store ------------------------------------------
  const f = () => new Float32Array(count);
  const P = {
    count,
    seed,
    aspect,
    regionCounts: new Array(6).fill(0),
    accessoryCount: 0,
    u: f(), v: f(), brightness: f(), sizeVar: f(),
    region: new Uint8Array(count),
    start: f(), dur: f(),
    spawnU: f(), spawnV: f(), ctrlU: f(), ctrlV: f(),
    tAppear: f(), driftAmpU: f(), driftAmpV: f(), driftW1: f(), driftW2: f(),
    driftPhase1: f(), driftPhase2: f(), driftGlow: f(),
    shimmerPhase: f(), shimmerFreq: f(), shimmerAmp: f(),
    hairPhase1: f(), hairPhase2: f(), hairFreq1: f(), hairFreq2: f(),
    swayAmp: f(), rootW: f(), gustOffset: f(),
    headW: f(), breathW: f(),
  };

  const regionDelay = [0, 0.02, 0.0, 0.03, 0.055, 0.03];
  const breathRegion = [0, 0.4, 0.85, 1.0, 0.15, 0.6];
  const sigmaHead = 0.58 * headSpan;

  // Awakening groups: a handful of loose dust clusters around the subject.
  const CLUSTERS = 14;
  const clusterU = new Float32Array(CLUSTERS);
  const clusterV = new Float32Array(CLUSTERS);
  const clusterPhase = new Float32Array(CLUSTERS);
  const clusterOmega = new Float32Array(CLUSTERS);
  const clusterAmp = new Float32Array(CLUSTERS);
  for (let c = 0; c < CLUSTERS; c++) {
    const ca = hash01(c + 11, seed ^ 0x0abc1234) * twoPi;
    const cr = 0.06 + 0.34 * Math.sqrt(hash01(c + 29, seed ^ 0x0def5678));
    clusterU[c] = clamp(cx + Math.cos(ca) * cr * 0.85, 0.08, 0.92);
    clusterV[c] = clamp(cy + Math.sin(ca) * cr, 0.08, 0.92);
    clusterPhase[c] = hash01(c + 41, seed ^ 0x1abc1234) * twoPi;
    clusterOmega[c] = 0.45 + 0.6 * hash01(c + 53, seed ^ 0x2abc1234);
    clusterAmp[c] = 0.018 + 0.022 * hash01(c + 67, seed ^ 0x3abc1234);
  }

  for (let i = 0; i < count; i++) {
    // ---- Selected LED target -------------------------------------------------
    const accPart = i < accQuota;
    const cell = accPart ? accSel[i] : otherSel[i - accQuota];
    const col = cell % width;
    const row = (cell - col) / width;
    // Sub-cell jitter stays inside the chosen cell so the region label holds.
    const jx = (rng() - 0.5) * 0.56;
    const jy = (rng() - 0.5) * 0.56;
    const u = clamp((col + 0.5 + jx) / width, 0.001, 0.999);
    const v = clamp((row + 0.5 + jy) / height, 0.001, 0.999);
    const reg = region[cell];
    const maskN = mask[cell] / 255;

    P.u[i] = u; P.v[i] = v; P.region[i] = reg; P.regionCounts[reg]++;
    if (reg === REGION.accessory) P.accessoryCount++;

    // ---- Region-aware LED brightness ----------------------------------------
    // Dark hair stays a step below skin and cloth but its strands (detail) and
    // silhouette (edge) lift individual dots so the hair mass reads as flowing
    // texture, not noise. Clothing highlights are compressed so folds stay
    // legible without clipping; jasmine keeps a bright, distinct band.
    const t = clamp(sampleTone(portrait, u, v), 0, 1);
    const det = sampleDetail(portrait, u, v);
    const ed = edge[cell];
    let led;
    if (reg === REGION.accessory) {
      led = 0.62 + 0.3 * t + 0.1 * det;
      led = clamp(led, 0.6, 0.98);
    } else if (reg === REGION.hair) {
      led = 0.22 + 0.58 * Math.pow(t, 0.9) + 0.36 * det + 0.16 * ed;
    } else if (reg === REGION.skin) {
      led = 0.17 + 0.56 * t + 0.26 * det + 0.12 * ed;
    } else if (reg === REGION.clothing) {
      led = 0.16 + 0.56 * t + 0.3 * det + 0.14 * ed;
    } else {
      led = 0.18 + 0.55 * Math.pow(t, 0.95) + 0.32 * det + 0.12 * ed;
    }
    led *= (0.62 + 0.38 * maskN) * (0.94 + 0.12 * rng());
    P.brightness[i] = clamp(led, 0.12, 0.97);
    P.sizeVar[i] = reg === REGION.accessory ? 0.97 + rng() * 0.1 : 0.93 + rng() * 0.14;

    // ---- Centre-outward formation schedule ----------------------------------
    const r = Math.min(1.08, Math.hypot(u - cx, v - cy) / maxRadius);
    const jitterDelay = rng() * 0.06;
    const delay = clamp(0.84 * Math.pow(r, 1.12) + regionDelay[reg] + jitterDelay, 0, 0.99);
    const start = TIMELINE.formStart + delay * TIMELINE.formStartSpan;
    const dur = TIMELINE.formDurMin + rng() * (TIMELINE.formDurMax - TIMELINE.formDurMin);
    P.start[i] = start;
    P.dur[i] = dur;

    // Spawn anchor (inside a drifting dust cluster) + curved path control point.
    const ci = Math.floor(rng() * CLUSTERS);
    const g1 = Math.sqrt(-2 * Math.log(Math.max(1e-6, rng()))) * Math.cos(twoPi * rng());
    const g2 = Math.sqrt(-2 * Math.log(Math.max(1e-6, rng()))) * Math.sin(twoPi * rng());
    const sx = clamp(clusterU[ci] + g1 * 0.026, 0.03, 0.97);
    const sy = clamp(clusterV[ci] + g2 * 0.028, 0.03, 0.97);
    P.spawnU[i] = sx; P.spawnV[i] = sy;
    const dx = u - sx;
    const dy = v - sy;
    const len = Math.hypot(dx, dy) || 1e-3;
    const bend = (rng() * 2 - 1) * 0.85 * (len + 0.06);
    const swirl = (rng() * 2 - 1) * 0.16;
    P.ctrlU[i] = (sx + u) / 2 + (-dy / len) * bend + (sx + u - 2 * cx) * 0.25 * swirl;
    P.ctrlV[i] = (sy + v) / 2 + (dx / len) * bend + (sy + v - 2 * cy) * 0.25 * swirl;

    // ---- Awakening drift (cluster-coherent so groups drift together) --------
    const groupKey = ci + reg * 131;
    const groupHash = hash01(groupKey, seed);
    const appearSpan = TIMELINE.awakenAppearEnd - TIMELINE.awakenStart;
    P.tAppear[i] = TIMELINE.awakenStart + (0.5 * groupHash + 0.5 * rng()) * appearSpan * 0.9 + 0.16 * r;
    P.driftAmpU[i] = clusterAmp[ci] * (0.75 + 0.5 * rng());
    P.driftAmpV[i] = clusterAmp[ci] * (0.75 + 0.5 * rng());
    P.driftW1[i] = clusterOmega[ci] * (0.92 + 0.16 * rng());
    P.driftW2[i] = 0.35 + rng() * 0.4;
    P.driftPhase1[i] = clusterPhase[ci] + (rng() - 0.5) * 0.6;
    P.driftPhase2[i] = clusterPhase[ci] * 1.7 + (rng() - 0.5) * 0.7;
    P.driftGlow[i] = reg === REGION.accessory ? 0.3 + rng() * 0.18 : 0.25 + rng() * 0.3;

    // ---- Shimmer: gentle LED breathing, no flicker --------------------------
    P.shimmerPhase[i] = rng() * twoPi;
    P.shimmerFreq[i] = 0.55 + rng() * 1.5;
    P.shimmerAmp[i] = reg === REGION.accessory ? 0.025 : 0.045;

    // ---- Per-strand hair sway parameters (real strands = coherent locks) ----
    const strandIdx = Math.floor(u * 46 + 0.7 * Math.sin(v * 6.0)) + 64;
    const s1 = hash01(strandIdx, seed ^ 0x1f123bb5);
    const s2 = hash01(strandIdx + 911, seed ^ 0x2f123bb5);
    const s3 = hash01(strandIdx + 1777, seed ^ 0x3f123bb5);
    const s4 = hash01(strandIdx + 2551, seed ^ 0x4f123bb5);
    P.hairPhase1[i] = s1 * twoPi + (rng() - 0.5) * 0.35;
    P.hairPhase2[i] = s2 * twoPi + (rng() - 0.5) * 0.35;
    P.hairFreq1[i] = (twoPi / 5.2) * (0.85 + 0.32 * s2);
    P.hairFreq2[i] = (twoPi / 2.9) * (0.8 + 0.5 * rng());
    P.swayAmp[i] = (0.62 + 0.56 * s3) * (0.9 + 0.15 * rng());
    P.gustOffset[i] = s4 * 1.2;
    // Hair sways more toward its loose ends; roots near the head stay anchored.
    const lengthT = clamp((v - (hairTop + 0.06)) / Math.max(0.1, 1 - hairTop - 0.06), 0, 1);
    const looseSide = 0.16 * clamp((u - 0.45) / 0.4, 0, 1) * clamp((v - 0.45) / 0.4, 0, 1);
    P.rootW[i] = reg === REGION.hair ? clamp(0.14 + 0.66 * lengthT + looseSide, 0, 1.1) : 0;

    // ---- 2.5D head + breathing weights --------------------------------------
    const hdx = (u - pivot.x) * aspect;
    const hdy = v - pivot.y;
    P.headW[i] = Math.exp(-(hdx * hdx + hdy * hdy) / (2 * sigmaHead * sigmaHead));
    const vertical = 0.35 + 0.65 * clamp((v - 0.18) / 0.6, 0, 1);
    const regBreath = reg === REGION.accessory ? 0.15 : breathRegion[reg] ?? 0.6;
    P.breathW[i] = regBreath * vertical;
  }

  P.hairTop = hairTop;
  P.pivot = pivot;
  P.centroid = { x: cx, y: cy };
  return P;
}
