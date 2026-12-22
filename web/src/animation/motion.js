// Per-frame motion for every particle: opening sequence (darkness, awakening
// drift, centre-outward formation) and continuous living motion (breathing,
// subtle 2.5D head movement, per-strand hair breeze, stable flowers, shimmer,
// soft pointer light and ripples). Purely JS; renderers consume `data`.
// Now uses TransitionEngine for unified transition + natural motion.
import { TIMELINE, TRANSITION_STYLES } from "./timeline.js";
import { createTransitionEngine } from "./transition.js";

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

    // Transition engine
    const styleName = options.transitionStyle ?? "gentle";
    const seed = particles.seed ?? manifest.seed ?? 20261221;
    this.transitionEngine = createTransitionEngine(styleName, seed, particles, manifest);

    // Pointer and ripple state
    this._pointer = null;
    this._boost = 0;
  }

  reset() {
    this.clock = 0;
    this.ripples.length = 0;
    this.transitionEngine.reset();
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
    this._pointer = pointer;
    this.computeAt(this.clock, params, pointer);
    return this.data;
  }

  computeAt(t, params = {}, pointer = null) {
    const P = this.particles;
    const out = this.data;
    const n = this.count;
    const A = P.aspect;

    // Build params for transition engine
    const motionParams = {
      hair: (params.hair ?? 1) * this.motionScale,
      breathing: (params.breathing ?? 1) * this.motionScale,
      movement: (params.movement ?? 1) * this.motionScale,
      naturalMotion: params.naturalMotion !== false,
      hairMotion: params.hairMotion !== false,
      breathingMotion: params.breathingMotion !== false,
      movementIntensity: params.movementIntensity ?? 1.0,
      windInfluence: params.windInfluence ?? 1.0,
      transitionStyle: params.transitionStyle ?? "gentle",
    };

    // Use transition engine for all phases
    const result = this.transitionEngine.computeAt(t, motionParams);
    const phaseData = result.data;
    this._bloomFactor = result.bloomFactor ?? 1.0;

    // Copy base transition data
    out.set(phaseData);

    // Add pointer light and ripples on top
    this._applyPointerAndRipples(t, pointer, P, A, out);

    return out;
  }

  getBloomFactor() {
    return this._bloomFactor;
  }

  _applyPointerAndRipples(t, pointer, P, A, out) {
    const n = this.count;
    const activePointer = pointer && pointer.active ? pointer : this._pointer;
    const ripples = this.ripples;
    const rippleCount = ripples.length;

    const uA = P.u;
    const vA = P.v;
    const brA = P.brightness;
    const regA = P.region;
    const shP = P.shimmerPhase;
    const shF = P.shimmerFreq;
    const shA = P.shimmerAmp;

    for (let i = 0; i < n; i++) {
      const o = i * 4;
      let boost = 0;

      // Soft pointer light
      if (activePointer) {
        const u = uA[i];
        const v = vA[i];
        const pu = (u - activePointer.u) * A;
        const pv = v - activePointer.v;
        const d2 = pu * pu + pv * pv;
        if (d2 < 0.045) boost += 0.36 * Math.exp(-d2 / (2 * 0.055 * 0.055));
      }

      // Ripples
      if (rippleCount > 0) {
        for (let k = 0; k < rippleCount; k++) {
          const rp = ripples[k];
          const age = t - rp.t0;
          if (age < 0 || age > RIPPLE_LIFETIME) continue;
          const u = uA[i];
          const v = vA[i];
          const bu = (u - rp.u) * A;
          const bv = v - rp.v;
          const dist = Math.sqrt(bu * bu + bv * bv) + 1e-6;
          const radius = 0.05 + age * 0.34;
          const band = (dist - radius) / 0.04;
          if (band > 3 || band < -3) continue;
          const life = 1 - age / RIPPLE_LIFETIME;
          const ring = Math.exp(-band * band) * life * life;
          boost += 0.42 * ring;
          // small outward push
          const pushH = 0.003 * ring * (band >= 0 ? 1 : 0.35);
          out[o] += ((bu / dist) * pushH) / A;
          out[o + 1] += (bv / dist) * pushH;
        }
      }

      // Apply boost to intensity
      if (boost > 0) {
        out[o + 2] *= (1 + boost);
      }
    }
  }

  // Getters for UI/state inspection
  get phase() {
    return this.transitionEngine.phase;
  }

  get transitionProgress() {
    return this.transitionEngine.transitionProgress;
  }

  isFormationComplete() {
    return this.transitionEngine.isFormationComplete();
  }

  isHandoverDone() {
    return this.transitionEngine.isHandoverDone();
  }

  // Change transition style (takes effect on next replay)
  setTransitionStyle(styleName) {
    if (TRANSITION_STYLES[styleName]) {
      const seed = this.particles.seed ?? this.manifest.seed ?? 20261221;
      this.transitionEngine = createTransitionEngine(styleName, seed, this.particles, this.manifest);
    }
  }
}