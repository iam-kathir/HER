// Per-frame motion for every particle: opening sequence (darkness, awakening
// drift, centre-outward formation) and continuous living motion (breathing,
// subtle 2.5D head movement, per-strand hair breeze, stable flowers, shimmer,
// soft pointer light and ripples). Purely JS; renderers consume `data`.
import { TIMELINE } from "./timeline.js";

const TWO_PI = Math.PI * 2;

function smoothstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const RIPPLE_LIFETIME = 1.8;

export class PortraitMotion {
  constructor(particles, manifest, options = {}) {
    this.particles = particles;
    this.manifest = manifest;
    this.count = particles.count;
    this.data = new Float32Array(this.count * 4);
    this.clock = 0;
    this.ripples = [];
    this.reducedMotion = Boolean(options.reducedMotion);
    this.motionScale = this.reducedMotion ? 0.55 : 1;
  }

  reset() {
    this.clock = 0;
    this.ripples.length = 0;
  }

  addRipple(u, v) {
    if (this.ripples.length >= 3) this.ripples.shift();
    this.ripples.push({ u, v, t0: this.clock });
  }

  update(dt, params, pointer) {
    this.clock += dt;
    if (this.ripples.length) {
      this.ripples = this.ripples.filter((r) => this.clock - r.t0 < RIPPLE_LIFETIME);
    }
    this.computeAt(this.clock, params, pointer);
    return this.data;
  }

  computeAt(t, params = {}, pointer = null) {
    const P = this.particles;
    const out = this.data;
    const n = this.count;
    const A = P.aspect;
    const hairParam = (params.hair ?? 1) * this.motionScale;
    const breathParam = (params.breathing ?? 1) * this.motionScale;
    const moveParam = (params.movement ?? 1) * this.motionScale;

    const ramp = smoothstep(TIMELINE.livingRampStart, TIMELINE.livingFull, t);
    const live = ramp > 0.0005;

    // Time-varying living fields (identical for all particles this frame).
    // No global portrait drift: the torso breathes, the head sways in 2.5D and
    // each hair lock moves on its own.
    const breathWave = Math.sin((TWO_PI * t) / 4.6);
    const rot = moveParam * (0.007 * Math.sin(t * 0.571) + 0.003 * Math.sin(t * 1.102 + 1.1) + 0.0015 * Math.sin(t * 0.9 + 0.4));
    const parallax = moveParam * (0.0045 * Math.sin(t * 0.757 + 0.7) + 0.002 * Math.sin(t * 0.62));
    const accSwayT = t * 0.74 + 0.6;
    const cxA = P.centroid.x * A;
    const pxA = P.pivot.x * A;
    const py = P.pivot.y;

    const activePointer = pointer && pointer.active ? pointer : null;
    const ripples = this.ripples;
    const rippleCount = ripples.length;

    // --- Particle data views ---
    const uA = P.u, vA = P.v, brA = P.brightness, sizeA = P.sizeVar, regA = P.region;
    const startA = P.start, durA = P.dur;
    const spU = P.spawnU, spV = P.spawnV, ctU = P.ctrlU, ctV = P.ctrlV;
    const tApp = P.tAppear, dAU = P.driftAmpU, dAV = P.driftAmpV;
    const dW1 = P.driftW1, dW2 = P.driftW2, dP1 = P.driftPhase1, dP2 = P.driftPhase2, dGlow = P.driftGlow;
    const shP = P.shimmerPhase, shF = P.shimmerFreq, shA = P.shimmerAmp;
    const hP1 = P.hairPhase1, hP2 = P.hairPhase2, hF1 = P.hairFreq1, hF2 = P.hairFreq2;
    const swA = P.swayAmp, rootA = P.rootW, gustO = P.gustOffset;
    const headA = P.headW, breathA = P.breathW;

    for (let i = 0; i < n; i++) {
      const u = uA[i], v = vA[i];
      const reg = regA[i];
      const b = brA[i];
      const o = i * 4;
      const start = startA[i];

      // ---- Continuous living displacement (height units → normalized) ------
      let du = 0;
      let dv = 0;
      if (live) {
        const uAspect = u * A;
        const hw = headA[i];
        let dxH = (uAspect - cxA) * 0.004 * breathWave * breathA[i] * breathParam;
        let dyH = -0.003 * breathWave * breathA[i] * breathParam;
        if (hw > 0.002) {
          // subtle 2.5D head rotation + parallax scale around the head pivot
          const rx = uAspect - pxA;
          const ry = v - py;
          dxH += hw * (-ry * rot + rx * parallax);
          dyH += hw * (rx * rot + ry * parallax);
        }
        if (reg === 1 && hairParam > 0) {
          // Per-strand breeze: coherent locks with a travelling wave down the
          // hair, plus sparse gentle gusts sweeping across from the right.
          const gustWave = Math.sin(TWO_PI * (t / 9.0 - u * 0.52 + v * 0.1) + gustO[i] * 0.35);
          const g = gustWave > 0.55 ? (gustWave - 0.55) / 0.45 : 0;
          const gust = g * g * g;
          const wave = 0.72 * Math.sin(hF1[i] * t + hP1[i] + v * 4.2 + u * 1.6) +
            0.34 * Math.sin(hF2[i] * t + hP2[i] + v * 7.8 - u * 2.2);
          const sway = (wave + 0.62 * gust) * swA[i] * rootA[i];
          const swayH = sway * hairParam * 0.0165;
          dxH += swayH;
          dyH += 0.2 * swayH * Math.cos(hF2[i] * t + hP2[i] + v * 6.0);
        } else if (reg === 4) {
          // Jasmine garland: attached to the hair, moves as one stable piece.
          const s = 0.0009 * hairParam * Math.sin(accSwayT + v * 2.2);
          dxH += s;
          dyH += 0.3 * s * Math.sin(t * 0.7 + 0.4 + v);
        }
        du = dxH / A;
        dv = dyH;
      }

      // ---- Soft pointer light + expanding ripples ---------------------------
      let boost = 0;
      if (activePointer) {
        const pu = (u - pointer.u) * A;
        const pv = v - pointer.v;
        const d2 = pu * pu + pv * pv;
        if (d2 < 0.045) boost += 0.36 * Math.exp(-d2 / (2 * 0.055 * 0.055));
      }
      if (rippleCount > 0) {
        for (let k = 0; k < rippleCount; k++) {
          const rp = ripples[k];
          const age = t - rp.t0;
          if (age < 0 || age > RIPPLE_LIFETIME) continue;
          const bu = (u - rp.u) * A;
          const bv = v - rp.v;
          const dist = Math.sqrt(bu * bu + bv * bv) + 1e-6;
          const radius = 0.05 + age * 0.34;
          const band = (dist - radius) / 0.04;
          if (band > 3 || band < -3) continue;
          const life = 1 - age / RIPPLE_LIFETIME;
          const ring = Math.exp(-band * band) * life * life;
          boost += 0.42 * ring;
          // small outward push, converted back to normalized frame units
          const pushH = 0.003 * ring * (band >= 0 ? 1 : 0.35);
          du += ((bu / dist) * pushH) / A;
          dv += (bv / dist) * pushH;
        }
      }

      if (t < start) {
        // ---- Awakening: dim drifting motes in loose groups ------------------
        const ta = tApp[i];
        if (!(t > ta)) { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
        const appear = smoothstep(ta, ta + 0.45, t);
        const fadeOut = 1 - smoothstep(start - 0.32, start, t);
        const alpha = appear * fadeOut;
        if (alpha <= 0.001) { out[o] = 0; out[o + 1] = 0; out[o + 2] = 0; out[o + 3] = 0; continue; }
        const w1 = dW1[i], w2 = dW2[i], p1 = dP1[i], p2 = dP2[i];
        const uu = clamp(spU[i] + dAU[i] * (Math.sin(w1 * t + p1) + 0.35 * Math.sin(w2 * 0.6 * t + p2)), 0.01, 0.99);
        const vv = clamp(spV[i] + dAV[i] * (Math.cos(w1 * 0.8 * t + p2) + 0.3 * Math.sin(w2 * t + p1)), 0.01, 0.99);
        out[o] = uu;
        out[o + 1] = vv;
        out[o + 2] = b * dGlow[i] * alpha * (1 + boost);
        out[o + 3] = sizeA[i];
      } else {
        // ---- Formation: curved flight from the drift cloud to the target ---
        let p = (t - start) / durA[i];
        if (p > 1) p = 1;
        const q = 1 - p;
        const e = 1 - q * q * q; // ease-out cubic
        const be = 1 - e;
        const settle = ramp * smoothstep(0.86, 1.0, p);
        const uu = be * be * spU[i] + 2 * be * e * ctU[i] + e * e * u + du * settle;
        const vv = be * be * spV[i] + 2 * be * e * ctV[i] + e * e * v + dv * settle;
        const shim = 1 + shA[i] * Math.sin(shF[i] * t + shP[i]);
        const fadeIn = smoothstep(0, 0.3, p);
        out[o] = uu;
        out[o + 1] = vv;
        out[o + 2] = b * fadeIn * shim * (1 + boost);
        out[o + 3] = sizeA[i];
      }
    }
    return out;
  }
}
