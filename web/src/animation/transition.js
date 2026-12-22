// Transition system: awakening, formation, settling, and handover to natural motion.
// Pure JS; no renderer dependencies. Uses seeded randomness for reproducibility.
// Designed for intimate, emotional transitions — like watching someone you love wake up.
import { TRANSITION_STYLES, TIMELINE } from "./timeline.js";

const TWO_PI = Math.PI * 2;

function smoothstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

function smootherstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * t * (t * (t * 6 - 15) + 10);
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Spring physics for organic settling
function springDamper(x, target, velocity, stiffness, damping, dt) {
  const force = stiffness * (target - x) - damping * velocity;
  const newVelocity = velocity + force * dt;
  const newX = x + newVelocity * dt;
  return { x: newX, v: newVelocity };
}

// Easing functions with emotional character
function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
function easeOutQuart(t) { return 1 - Math.pow(1 - t, 4); }
function easeOutQuint(t) { return 1 - Math.pow(1 - t, 5); }
function easeOutExpo(t) { return t === 1 ? 1 : 1 - Math.pow(2, -10 * t); }
function easeOutBack(t) { const c1 = 1.70158; const c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
function easeOutElastic(t) { const c4 = (2 * Math.PI) / 3; return t === 0 ? 0 : t === 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1; }
function easeInOutSine(t) { return -(Math.cos(Math.PI * t) - 1) / 2; }

// Intimate, tender easing — slow start, gentle arrival, slight overshoot
function easeIntimate(t) {
  if (t < 0.6) return 0.5 * Math.pow(t / 0.6, 3);
  const x = (t - 0.6) / 0.4;
  return 0.5 + 0.5 * (1 - Math.pow(1 - x, 3)) + 0.08 * Math.sin(x * Math.PI);
}

// Reverent easing — very slow, almost hesitant, then gentle certainty
function easeReverent(t) {
  return Math.pow(t, 2.5) * (1 + 0.15 * Math.sin(t * Math.PI * 2));
}

// Protective easing — quick initial move, then very slow careful approach
function easeProtective(t) {
  if (t < 0.3) return easeOutCubic(t / 0.3) * 0.7;
  return 0.7 + 0.3 * easeInOutSine((t - 0.3) / 0.7);
}

// Seeded random for deterministic transitions
function mulberry32(seed) {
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

// Easing function lookup
const EASING_FNS = {
  easeOutCubic,
  easeOutQuart,
  easeOutQuint,
  easeOutExpo,
  easeOutBack,
  easeOutElastic,
  easeIntimate,
  easeReverent,
  easeProtective,
};

// Intensity curve functions
const INTENSITY_CURVES = {
  linear: (t) => t,
  slow: (t) => t * t,
  quick: (t) => 1 - (1 - t) * (1 - t),
  verySlow: (t) => Math.pow(t, 3),
  punchy: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2,
  slowRise: (t) => Math.pow(t, 1.5),
  gentleRise: (t) => Math.sqrt(t),
  immediate: (t) => t > 0.1 ? 1 : t * 10,
  // Emotional curves
  tender: (t) => t < 0.5 ? 2 * t * t : 1 - Math.pow(1 - t, 2) / 2,
  reverent: (t) => Math.pow(t, 1.8),
  protective: (t) => t < 0.4 ? Math.pow(t / 0.4, 2) * 0.6 : 0.6 + 0.4 * Math.sqrt((t - 0.4) / 0.6),
};

// Bloom ramp functions
const BLOOM_RAMPS = {
  gentle: (t) => smoothstep(0.3, 0.8, t),
  gradual: (t) => smoothstep(0.2, 0.9, t),
  sharp: (t) => smoothstep(0.5, 0.7, t),
  minimal: (t) => smoothstep(0.5, 1.0, t) * 0.5,
  none: () => 0,
  // Emotional bloom
  tender: (t) => smoothstep(0.4, 0.9, t) * 0.85,
  reverent: (t) => smoothstep(0.5, 1.0, t) * 0.6,
  protective: (t) => smoothstep(0.3, 0.7, t) * 0.7,
};

export class TransitionEngine {
  constructor(styleName, seed, particles, manifest) {
    this.styleName = styleName;
    this.style = TRANSITION_STYLES[styleName] ?? TRANSITION_STYLES.gentle;
    this.seed = seed;
    this.rng = mulberry32(seed ^ 0x7a3b2c1d);
    this.particles = particles;
    this.manifest = manifest;

    // Merge style timing with base TIMELINE
    this.timeline = { ...TIMELINE, ...this.style.timing };

    // Precompute awakening clusters
    this._initAwakeningClusters();

    // Precompute formation path parameters per particle
    this._initFormationPaths();

    // Spring state for settling (per particle)
    this._springState = {
      u: new Float32Array(particles.count),
      v: new Float32Array(particles.count),
      vu: new Float32Array(particles.count),
      vv: new Float32Array(particles.count),
      initialized: false,
    };

    // State
    this.phase = "darkness";
    this.transitionProgress = 0;
    this.formationComplete = false;
    this.handoverDone = false;
  }

  _initAwakeningClusters() {
    const { clusterCount, spawnRadius, driftAmplitude, driftSpeed } = this.style.awakening;
    const CLUSTERS = clusterCount;
    this.clusters = {
      count: CLUSTERS,
      u: new Float32Array(CLUSTERS),
      v: new Float32Array(CLUSTERS),
      phase: new Float32Array(CLUSTERS),
      omega: new Float32Array(CLUSTERS),
      amp: new Float32Array(CLUSTERS),
      driftAmp: new Float32Array(CLUSTERS),
      driftSpeed: new Float32Array(CLUSTERS),
    };

    const cx = this.particles.centroid.x;
    const cy = this.particles.centroid.y;

    for (let c = 0; c < CLUSTERS; c++) {
      const ca = hash01(c + 11, this.seed ^ 0x0abc1234) * TWO_PI;
      const cr = 0.06 + 0.34 * Math.sqrt(hash01(c + 29, this.seed ^ 0x0def5678));
      this.clusters.u[c] = clamp(cx + Math.cos(ca) * cr * 0.85, 0.08, 0.92);
      this.clusters.v[c] = clamp(cy + Math.sin(ca) * cr, 0.08, 0.92);
      this.clusters.phase[c] = hash01(c + 41, this.seed ^ 0x1abc1234) * TWO_PI;
      this.clusters.omega[c] = 0.45 + 0.6 * hash01(c + 53, this.seed ^ 0x2abc1234);
      this.clusters.amp[c] = 0.018 + 0.022 * hash01(c + 67, this.seed ^ 0x3abc1234);
      this.clusters.driftAmp[c] = this.clusters.amp[c] * driftAmplitude;
      this.clusters.driftSpeed[c] = (0.35 + this.rng() * 0.4) * driftSpeed;
    }
  }

  _initFormationPaths() {
    const P = this.particles;
    const n = P.count;
    const { pathStrategy, easing, stagger, overshoot } = this.style.formation;

    this.formationPaths = {
      strategy: pathStrategy,
      easingFn: EASING_FNS[easing] ?? easeIntimate,
      stagger,
      overshoot,
      ctrlU: new Float32Array(n),
      ctrlV: new Float32Array(n),
      spawnU: new Float32Array(n),
      spawnV: new Float32Array(n),
      start: new Float32Array(n),
      dur: new Float32Array(n),
      // Per-particle settling config
      settleDelay: new Float32Array(n),
      settleDur: new Float32Array(n),
      overshootAmount: new Float32Array(n),
    };

    for (let i = 0; i < n; i++) {
      const u = P.u[i];
      const v = P.v[i];
      const reg = P.region[i];

      this.formationPaths.spawnU[i] = P.spawnU[i];
      this.formationPaths.spawnV[i] = P.spawnV[i];

      const dx = u - P.spawnU[i];
      const dy = v - P.spawnV[i];
      const len = Math.hypot(dx, dy) || 1e-3;

      let bend, swirl;
      if (pathStrategy === "bezierSpring" || pathStrategy === "bezierWave") {
        bend = (this.rng() * 2 - 1) * 1.1 * (len + 0.08);
        swirl = (this.rng() * 2 - 1) * 0.22;
      } else if (pathStrategy === "spiral") {
        bend = (this.rng() * 2 - 1) * 0.7 * (len + 0.06);
        swirl = (this.rng() * 2 - 1) * 0.35;
      } else if (pathStrategy === "direct") {
        bend = 0;
        swirl = 0;
      } else {
        bend = (this.rng() * 2 - 1) * 0.85 * (len + 0.06);
        swirl = (this.rng() * 2 - 1) * 0.16;
      }

      const cx = P.centroid.x;
      const cy = P.centroid.y;
      const sx = P.spawnU[i];
      const sy = P.spawnV[i];

      this.formationPaths.ctrlU[i] = (sx + u) / 2 + (-dy / len) * bend + (sx + u - 2 * cx) * 0.25 * swirl;
      this.formationPaths.ctrlV[i] = (sy + v) / 2 + (dx / len) * bend + (sy + v - 2 * cy) * 0.25 * swirl;

      // Formation timing with stagger (matching original particle-system.js logic)
      const r = Math.min(1.08, Math.hypot(u - cx, v - cy) / Math.max(0.05, this.manifest.subject.max_radius_norm));
      const regionDelay = [0, 0.02, 0.0, 0.03, 0.055, 0.03];
      const jitterDelay = this.rng() * 0.06;
      const delay = clamp(0.84 * Math.pow(r, 1.12) + regionDelay[reg] + jitterDelay, 0, 0.99);
      const baseDelay = this.timeline.formStart + delay * this.timeline.formStartSpan;
      const staggerOffset = (this.rng() * 0.06 + 0.02) * stagger;
      this.formationPaths.start[i] = baseDelay + staggerOffset;
      this.formationPaths.dur[i] = this.timeline.formDurMin + this.rng() * (this.timeline.formDurMax - this.timeline.formDurMin);

      // Settling config per particle
      this.formationPaths.settleDelay[i] = this.rng() * 0.4; // Staggered settling
      this.formationPaths.settleDur[i] = 0.8 + this.rng() * 0.6; // 0.8-1.4s settling
      this.formationPaths.overshootAmount[i] = (this.rng() * 0.015) * (reg === 1 ? 1.5 : 1.0); // Hair overshoots more
    }
  }

  // Initialize spring state from formation end positions
  _initSprings(t) {
    const P = this.particles;
    const n = P.count;
    const s = this._springState;
    
    for (let i = 0; i < n; i++) {
      const start = this.formationPaths.start[i];
      const dur = this.formationPaths.dur[i];
      const p = Math.min(1, Math.max(0, (t - start) / dur));
      const easingFn = this.formationPaths.easingFn;
      const e = easingFn(p);
      const be = 1 - e;
      
      let uu, vv;
      const ctrlU = this.formationPaths.ctrlU[i];
      const ctrlV = this.formationPaths.ctrlV[i];
      const spU = this.formationPaths.spawnU[i];
      const spV = this.formationPaths.spawnV[i];
      
      uu = be * be * spU + 2 * be * e * ctrlU + e * e * P.u[i];
      vv = be * be * spV + 2 * be * e * ctrlV + e * e * P.v[i];
      
      s.u[i] = uu;
      s.v[i] = vv;
      s.vu[i] = 0;
      s.vv[i] = 0;
    }
    s.initialized = true;
  }

  computeAt(t, params = {}) {
    const P = this.particles;
    const n = P.count;
    const out = new Float32Array(n * 4);
    const phaseOut = new Uint8Array(n);

    this._updatePhase(t);

    const A = P.aspect;
    const intensityCurve = INTENSITY_CURVES[this.style.visual.brightnessCurve] ?? INTENSITY_CURVES.tender;
    const bloomRamp = BLOOM_RAMPS[this.style.visual.bloomRamp] ?? BLOOM_RAMPS.tender;
    const sizeEvolution = this.style.visual.sizeEvolution ?? 1.0;

    const { hair: hairParam = 1, breathing: breathParam = 1, movement: moveParam = 1 } = params;
    const naturalMotion = params.naturalMotion !== false;
    const hairMotion = params.hairMotion !== false;
    const breathingMotion = params.breathingMotion !== false;
    const movementIntensity = params.movementIntensity ?? 1.0;
    const windInfluence = params.windInfluence ?? 1.0;

    const formationProg = t < this.timeline.formStart ? 0 :
      t > this.timeline.completeAt ? 1 :
      (t - this.timeline.formStart) / (this.timeline.completeAt - this.timeline.formStart);

    const awakeningProg = t < this.timeline.awakenStart ? 0 :
      t > this.timeline.awakenAppearEnd ? 1 :
      (t - this.timeline.awakenStart) / (this.timeline.awakenAppearEnd - this.timeline.awakenStart);

    const breathWave = Math.sin((TWO_PI * t) / 4.6);
    const rot = moveParam * movementIntensity * (0.007 * Math.sin(t * 0.571) + 0.003 * Math.sin(t * 1.102 + 1.1) + 0.0015 * Math.sin(t * 0.9 + 0.4));
    const parallax = moveParam * movementIntensity * (0.0045 * Math.sin(t * 0.757 + 0.7) + 0.002 * Math.sin(t * 0.62));
    const accSwayT = t * 0.74 + 0.6;
    const cxA = P.centroid.x * A;
    const pxA = P.pivot.x * A;
    const py = P.pivot.y;

    const gustWave = Math.sin(TWO_PI * (t / 9.0 - 0.52 + 0.1) + 0.35);
    const g = gustWave > 0.55 ? (gustWave - 0.55) / 0.45 : 0;
    const gust = g * g * g * windInfluence;

    const transitionProg = this._getTransitionProgress(t);

    for (let i = 0; i < n; i++) {
      const u = P.u[i];
      const v = P.v[i];
      const reg = P.region[i];
      const b = P.brightness[i];
      const o = i * 4;

      let du = 0, dv = 0;
      let intensity = 0;
      let sizeMul = P.sizeVar[i];
      let phase = 0;

      // Living displacement (computed once, used in settling+living)
      if (this.phase === "settling" || this.phase === "living") {
        const uAspect = u * A;
        const hw = P.headW[i];
        let dxH = (uAspect - cxA) * 0.004 * breathWave * P.breathW[i] * breathParam;
        let dyH = -0.003 * breathWave * P.breathW[i] * breathParam;

        if (hw > 0.002) {
          const rx = uAspect - pxA;
          const ry = v - py;
          dxH += hw * (-ry * rot + rx * parallax);
          dyH += hw * (rx * rot + ry * parallax);
        }

        if (reg === 1 && hairParam > 0 && hairMotion && naturalMotion) {
          const s1 = P.hairPhase1[i];
          const s2 = P.hairPhase2[i];
          const f1 = P.hairFreq1[i];
          const f2 = P.hairFreq2[i];
          const swA = P.swayAmp[i];
          const rootA = P.rootW[i];
          const gustO = P.gustOffset[i];

          const wave = 0.72 * Math.sin(f1 * t + s1 + v * 4.2 + u * 1.6) +
            0.34 * Math.sin(f2 * t + s2 + v * 7.8 - u * 2.2);
          const sway = (wave + 0.62 * gust) * swA * rootA;
          const swayH = sway * hairParam * 0.0165;
          dxH += swayH;
          dyH += 0.2 * swayH * Math.cos(f2 * t + s2 + v * 6.0);
        } else if (reg === 4) {
          const s = 0.0009 * hairParam * Math.sin(accSwayT + v * 2.2);
          dxH += s;
          dyH += 0.3 * s * Math.sin(t * 0.7 + 0.4 + v);
        }
        du = dxH / A;
        dv = dyH;
      }

      if (t < this.timeline.darknessEnd) {
        // DARKNESS
        phase = 0;
        out[o] = 0; out[o+1] = 0; out[o+2] = 0; out[o+3] = 0;
      } else if (t < this.timeline.awakenAppearEnd) {
        // AWAKENING — gentle emergence
        phase = 1;
        const ta = P.tAppear[i];
        if (!(t > ta)) { out[o]=0; out[o+1]=0; out[o+2]=0; out[o+3]=0; }
        else {
          const appear = smoothstep(ta, ta + 0.45, t);
          const startTime = this.formationPaths.start[i];
          const fadeOut = 1 - smoothstep(startTime - 0.32, startTime, t);
          const alpha = appear * fadeOut;
          if (alpha <= 0.001) { out[o]=0; out[o+1]=0; out[o+2]=0; out[o+3]=0; }
          else {
            const ci = Math.floor(this.rng() * this.clusters.count);
            const w1 = this.clusters.omega[ci];
            const w2 = this.clusters.driftSpeed[ci];
            const p1 = this.clusters.phase[ci];
            const p2 = this.clusters.phase[ci] * 1.7;

            const uu = clamp(this.clusters.u[ci] + this.clusters.driftAmp[ci] *
              (Math.sin(w1 * t + p1) + 0.35 * Math.sin(w2 * 0.6 * t + p2)), 0.01, 0.99);
            const vv = clamp(this.clusters.v[ci] + this.clusters.driftAmp[ci] *
              (Math.cos(w1 * 0.8 * t + p2) + 0.3 * Math.sin(w2 * t + p1)), 0.01, 0.99);

            const driftGlow = P.driftGlow[i];
            intensity = b * driftGlow * alpha * intensityCurve(awakeningProg);
            out[o] = uu; out[o+1] = vv; out[o+2] = intensity;
            out[o+3] = sizeMul * (0.7 + 0.5 * transitionProg);
          }
        }
      } else if (t < this.timeline.completeAt) {
        // FORMATION — intimate arrival with emotional easing
        phase = 2;
        const start = this.formationPaths.start[i];
        const dur = this.formationPaths.dur[i];
        let p = (t - start) / dur;
        if (p < 0) { out[o]=0; out[o+1]=0; out[o+2]=0; out[o+3]=0; }
        else {
          if (p > 1) p = 1;
          const easingFn = this.formationPaths.easingFn;
          const e = easingFn(p);
          const be = 1 - e;

          let uu, vv;
          const ctrlU = this.formationPaths.ctrlU[i];
          const ctrlV = this.formationPaths.ctrlV[i];
          const spU = this.formationPaths.spawnU[i];
          const spV = this.formationPaths.spawnV[i];

          if (this.formationPaths.strategy === "spiral") {
            const angle = TWO_PI * 1.5 * (1 - e) + (u - 0.5) * 0.5;
            const radius = (1 - e) * 0.3;
            uu = u + Math.cos(angle) * radius * (1 - e);
            vv = v + Math.sin(angle) * radius * (1 - e);
          } else {
            uu = be * be * spU + 2 * be * e * ctrlU + e * e * u;
            vv = be * be * spV + 2 * be * e * ctrlV + e * e * v;
            
            // Gentle overshoot near the end for intimate feel
            const overshoot = this.formationPaths.overshootAmount[i];
            if (overshoot > 0 && e > 0.85) {
              const overshootFactor = (e - 0.85) / 0.15;
              const push = Math.sin(overshootFactor * Math.PI) * overshoot;
              uu += push * (u - ctrlU);
              vv += push * (v - ctrlV);
            }
          }

          // Living displacement ramps in during formation
          const settleRamp = smoothstep(this.timeline.livingRampStart, this.timeline.completeAt, t);
          const duSettle = du * settleRamp;
          const dvSettle = dv * settleRamp;

          const shim = 1 + P.shimmerAmp[i] * Math.sin(P.shimmerFreq[i] * t + P.shimmerPhase[i]);
          const fadeIn = smoothstep(0, 0.3, p);
          const visualProg = intensityCurve(formationProg);

          intensity = b * fadeIn * shim * visualProg;
          out[o] = uu + duSettle;
          out[o+1] = vv + dvSettle;
          out[o+2] = intensity;
          out[o+3] = sizeMul * sizeEvolution * (0.85 + 0.15 * e);
        }
      } else if (t < this.timeline.livingFull) {
        // SETTLING — spring physics, staggered, organic
        phase = 3;
        if (!this.formationComplete) {
          this.formationComplete = true;
          // Initialize springs at formation end positions
          this._initSprings(this.timeline.completeAt);
        }
        if (!this._springState.initialized) this._initSprings(t);

        const settleProg = smoothstep(this.timeline.completeAt, this.timeline.livingFull, t);
        const s = this._springState;
        const settleDelay = this.formationPaths.settleDelay[i];
        const settleDur = this.formationPaths.settleDur[i];
        
        // Staggered spring settling
        let particleSettleProg = 0;
        if (settleProg > settleDelay) {
          particleSettleProg = Math.min(1, (settleProg - settleDelay) / (1 - settleDelay));
        }
        
        // Spring toward target (u + du, v + dv)
        const targetU = u + du;
        const targetV = v + dv;
        
        if (particleSettleProg > 0) {
          const stiffness = 25 + this.rng() * 15; // Varied stiffness
          const damping = 6 + this.rng() * 4;
          const dt = 1/60 * particleSettleProg; // Scaled time step
          
          const springU = springDamper(s.u[i], targetU, s.vu[i], stiffness, damping, dt);
          const springV = springDamper(s.v[i], targetV, s.vv[i], stiffness, damping, dt);
          
          s.u[i] = springU.x; s.vu[i] = springU.v;
          s.v[i] = springV.x; s.vv[i] = springV.v;
          
          out[o] = s.u[i];
          out[o+1] = s.v[i];
        } else {
          out[o] = u; out[o+1] = v;
        }

        const shim = 1 + P.shimmerAmp[i] * Math.sin(P.shimmerFreq[i] * t + P.shimmerPhase[i]);
        // Settling phase: full intensity immediately (like original), curve only during formation
        intensity = b * shim;
        out[o+2] = intensity;
        out[o+3] = sizeMul * sizeEvolution;
      } else {
        // LIVING — fully settled, breathing naturally
        phase = 4;
        if (!this.handoverDone) this.handoverDone = true;

        const visualProg = intensityCurve(1.0);
        const shim = 1 + P.shimmerAmp[i] * Math.sin(P.shimmerFreq[i] * t + P.shimmerPhase[i]);
        intensity = b * shim * visualProg;
        out[o] = u + du;
        out[o+1] = v + dv;
        out[o+2] = intensity;
        out[o+3] = sizeMul * sizeEvolution;
      }

      phaseOut[i] = phase;
    }

    this.transitionProgress = this._getTransitionProgress(t);
    const bloomFactor = 1 + bloomRamp(this.transitionProgress);

    return {
      data: out,
      phase: phaseOut,
      transitionProgress: this.transitionProgress,
      phaseName: this.phase,
      bloomFactor,
    };
  }

  _updatePhase(t) {
    if (t < this.timeline.darknessEnd) this.phase = "darkness";
    else if (t < this.timeline.awakenAppearEnd) this.phase = "awakening";
    else if (t < this.timeline.completeAt) this.phase = "formation";
    else if (t < this.timeline.livingFull) this.phase = "settling";
    else this.phase = "living";
  }

  _getTransitionProgress(t) {
    if (t < this.timeline.darknessEnd) return 0;
    if (t > this.timeline.livingFull) return 1;
    return (t - this.timeline.darknessEnd) / (this.timeline.livingFull - this.timeline.darknessEnd);
  }

  reset() {
    this.phase = "darkness";
    this.transitionProgress = 0;
    this.formationComplete = false;
    this.handoverDone = false;
    this._springState.initialized = false;
  }

  isFormationComplete() { return this.formationComplete; }
  isHandoverDone() { return this.handoverDone; }
}

export function createTransitionEngine(styleName, seed, particles, manifest) {
  return new TransitionEngine(styleName, seed, particles, manifest);
}