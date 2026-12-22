// HER — A Living LED Portrait: application orchestrator.
// Loads the private blueprint, builds particles, drives the motion clock and
// hands the frame buffer to the active renderer. No image ever reaches this page.
import { loadBlueprint } from "./core/blueprint.js";
import { processPortrait } from "./core/image-processor.js";
import { generateParticles } from "./particles/particle-system.js";
import { PortraitMotion } from "./animation/motion.js";
import { WebGLRenderer } from "./rendering/webgl-renderer.js";
import { Canvas2DRenderer } from "./rendering/canvas2d-renderer.js";
import { DENSITY_PROFILES, DEFAULT_SETTINGS, SETTING_LIMITS, TRANSITION_STYLES } from "./animation/timeline.js";
import { loadSettings, saveSettings, clearStoredSettings, applyPreset } from "./core/settings.js";
import { clientToPortrait } from "./rendering/layout.js";
import { Controls } from "./ui/controls.js";

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export class HerApp {
  constructor(appEl, canvas) {
    this.appEl = appEl;
    this.canvas = canvas;
    this.reducedMotion = Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    this.settings = loadSettings();
    this.playing = true;
    this.settings.playing = true;
    this.exportSeconds = 8;

    this.blueprint = null;
    this.portrait = null;
    this.particles = null;
    this.motion = null;
    this.renderer = null;
    this.ui = null;
    this.ready = false;

    this.cssW = 1;
    this.cssH = 1;
    this.dpr = 1;
    this.aspect = 1;
    this.pointer = { u: 0.5, v: 0.5, active: false };
    this.dirty = true;
    this.recording = false;

    this._lastFrameTs = 0;
    this._fpsEma = 0;
    this._workEma = 0;
    this._renderEma = 0;
    this._intervals = [];

    this.perf = {
      backend: null,
      bloom: false,
      gpu: null,
      particles: 0,
      accessoryParticles: 0,
      width: 0,
      height: 0,
      dpr: 1,
      fps: 0,
      avgFps: 0,
      frameMs: 0,
      renderMs: 0,
      clock: 0,
      frames: 0,
      profile: this.settings.densityProfile,
      recording: false,
      reducedMotion: this.reducedMotion,
    };
    window.__herPerf = this.perf;

    this._frame = this._frame.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._onPointerLeave = this._onPointerLeave.bind(this);
    this._onVisibility = this._onVisibility.bind(this);
  }

  async init() {
    this.blueprint = await loadBlueprint();
    this.portrait = processPortrait(this.blueprint);
    this.aspect = this.blueprint.manifest.source.aspect ?? 1;

    const preferCanvas = new URLSearchParams(location.search).get("renderer") === "canvas2d";
    if (!preferCanvas) {
      try {
        this.renderer = new WebGLRenderer(this.canvas);
      } catch (err) {
        console.warn("WebGL2 unavailable, falling back to Canvas 2D:", err);
      }
    }
    if (!this.renderer) this.renderer = new Canvas2DRenderer(this.canvas);

    this._buildParticles();
    this._applyQueryParams();
    this._applyResize();

    window.addEventListener("resize", () => this._applyResize());
    window.addEventListener("pointermove", this._onPointerMove, { passive: true });
    window.addEventListener("pointerdown", this._onPointerDown, { passive: true });
    window.addEventListener("pointerup", this._onPointerUp, { passive: true });
    window.addEventListener("pointercancel", this._onPointerUp, { passive: true });
    document.documentElement.addEventListener("pointerleave", this._onPointerLeave);
    window.addEventListener("blur", this._onPointerLeave);
    document.addEventListener("visibilitychange", this._onVisibility);

    this.ready = true;
    this.appEl.dataset.state = "live";
    this._lastFrameTs = 0;
    requestAnimationFrame(this._frame);
  }

  fail(err) {
    this.appEl.dataset.state = "error";
    const setup = document.getElementById("setup");
    const detail = document.getElementById("setup-detail");
    if (setup) setup.hidden = false;
    if (detail) detail.textContent = err?.message || String(err);
    if (this.ui) this.ui.setChromeIdle(false);
  }

  _buildParticles() {
    const profile = DENSITY_PROFILES[this.settings.densityProfile] ?? DENSITY_PROFILES.balanced;
    const clock = this.motion ? this.motion.clock : 0;
    const ripples = this.motion ? this.motion.ripples.slice() : [];
    this.particles = generateParticles(this.portrait, this.blueprint.manifest, { count: profile.count });
    this.motion = new PortraitMotion(this.particles, this.blueprint.manifest, {
      reducedMotion: this.reducedMotion,
      transitionStyle: this.settings.transitionStyle ?? "gentle",
    });
    this.motion.clock = clock;
    this.motion.ripples = ripples;
    this.perf.particles = this.particles.count;
    this.perf.accessoryParticles = this.particles.accessoryCount;
    this.perf.profile = this.settings.densityProfile;
  }

  _applyResize() {
    this.cssW = Math.max(1, window.innerWidth);
    this.cssH = Math.max(1, window.innerHeight);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.renderer) this.renderer.resize(this.cssW, this.cssH, this.dpr, this.aspect);
    Object.assign(this.perf, {
      backend: this.renderer?.name ?? null,
      bloom: Boolean(this.renderer?.bloom),
      gpu: this.renderer?.gpu ?? null,
      width: this.cssW,
      height: this.cssH,
      dpr: this.dpr,
    });
    this.dirty = true;
  }

  _motionParams() {
    const s = this.settings;
    return {
      hair: s.hair,
      breathing: s.breathing,
      movement: s.movement,
      naturalMotion: s.naturalMotion !== false,
      hairMotion: s.hairMotion !== false,
      breathingMotion: s.breathingMotion !== false,
      movementIntensity: s.movementIntensity ?? 1.0,
      windInfluence: s.windInfluence ?? 1.0,
      transitionStyle: s.transitionStyle ?? "gentle",
    };
  }

  _frame(ts) {
    requestAnimationFrame(this._frame);
    if (!this.ready) return;
    const prev = this._lastFrameTs;
    this._lastFrameTs = ts;
    let dt = prev ? (ts - prev) / 1000 : 0;
    if (dt < 0) dt = 0;
    if (dt > 0.05) dt = 0.05; // clamp long pauses / tab switches

    const visible = !document.hidden;
    if (prev && this.playing && visible) {
      const interval = ts - prev;
      if (interval > 0 && interval < 250) {
        const inst = 1000 / interval;
        this._fpsEma = this._fpsEma ? this._fpsEma * 0.9 + inst * 0.1 : inst;
        this._intervals.push(interval);
        if (this._intervals.length > 180) this._intervals.shift();
      }
    }

    const s = this.settings;
    const params = this._motionParams();
    const t0 = performance.now();
    let advanced = false;
    if (this.playing) {
      this.motion.update(dt * s.speed, params, this.pointer.active ? this.pointer : null);
      advanced = true;
      this.dirty = true;
    } else if (this.dirty) {
      // Paused but something changed (settings, resize, density): redraw once.
      this.motion.computeAt(this.motion.clock, params, null);
    }
    const t1 = performance.now();

    let didRender = false;
    if (this.dirty || this.recording) {
      this.renderer.render(this.motion.data, this.motion.count, {
        particleSize: s.particleSize,
        glow: s.glow,
        exposure: 1,
        bloom: this.motion.getBloomFactor?.() ?? 1.0,
      });
      this.dirty = false;
      didRender = true;
    }
    const t2 = performance.now();

    if (advanced || didRender) {
      const work = t2 - t0;
      const renderMs = t2 - t1;
      this._workEma = this._workEma ? this._workEma * 0.9 + work * 0.1 : work;
      this._renderEma = this._renderEma ? this._renderEma * 0.9 + renderMs * 0.1 : renderMs;
      const p = this.perf;
      p.fps = this._fpsEma ? Math.round(this._fpsEma * 10) / 10 : 0;
      if (this._intervals.length) {
        let sum = 0;
        for (const v of this._intervals) sum += v;
        p.avgFps = Math.round((1000 / (sum / this._intervals.length)) * 10) / 10;
      }
      p.frameMs = Math.round(this._workEma * 100) / 100;
      p.renderMs = Math.round(this._renderEma * 100) / 100;
      p.clock = Math.round(this.motion.clock * 1000) / 1000;
      p.frames++;
    }
  }

  _emitChange() {
    this.ui?.sync();
  }

  // ---- Public state changes (used by UI, keyboard, tests) -------------------

  updateSetting(key, value) {
    if (key === "densityProfile") {
      if (!(value in DENSITY_PROFILES) || value === this.settings.densityProfile) return;
      this.settings.densityProfile = value;
      this._buildParticles();
    } else if (key in SETTING_LIMITS) {
      const num = Number(value);
      if (!Number.isFinite(num)) return;
      const [lo, hi] = SETTING_LIMITS[key];
      const clamped = Math.round(Math.min(hi, Math.max(lo, num)) * 100) / 100;
      if (clamped === this.settings[key]) return;
      this.settings[key] = clamped;
    } else {
      return;
    }
    saveSettings(this.settings);
    this.dirty = true;
    this._emitChange();
  }

  setPlaying(value) {
    this.playing = Boolean(value);
    this.dirty = true;
    this._emitChange();
  }

  togglePlay() {
    this.setPlaying(!this.playing);
  }

  replay() {
    if (!this.motion) return;
    this.motion.reset();
    this.motion.clock = 0;
    this.playing = true;
    this.dirty = true;
    this._fpsEma = 0;
    this._intervals.length = 0;
    this._emitChange();
  }

  resetSettings() {
    clearStoredSettings();
    const prevProfile = this.settings.densityProfile;
    this.settings = { ...DEFAULT_SETTINGS, playing: this.playing };
    if (this.settings.densityProfile !== prevProfile) this._buildParticles();
    this.dirty = true;
    this._emitChange();
  }

  applyPreset(key) {
    const presets = this._getPresets();
    const preset = presets[key];
    if (!preset) return;
    const prevProfile = this.settings.densityProfile;
    this.settings = applyPreset(this.settings, preset);
    if (this.settings.densityProfile !== prevProfile) this._buildParticles();
    this.dirty = true;
    this._emitChange();
  }

  setTransitionStyle(styleName) {
    if (!TRANSITION_STYLES[styleName] || styleName === this.settings.transitionStyle) return;
    this.settings.transitionStyle = styleName;
    saveSettings(this.settings);
    // Rebuild particles with new transition style (will take effect on next replay)
    this.motion.setTransitionStyle(styleName);
    this.dirty = true;
    this._emitChange();
  }

  _getPresets() {
    // Dynamic import to avoid circular dependency
    const { getPresets } = require("./core/settings.js");
    return getPresets();
  }

  // Parse ?profile=, ?transition=, and ?time= query params for reproducible reviews
  _applyQueryParams() {
    const params = new URLSearchParams(location.search);
    const profile = params.get("profile");
    if (profile) {
      const presets = this._getPresets();
      if (presets[profile]) {
        const prevProfile = this.settings.densityProfile;
        this.settings = applyPreset(this.settings, presets[profile]);
        if (this.settings.densityProfile !== prevProfile) this._buildParticles();
      }
    }
    const transition = params.get("transition");
    if (transition && TRANSITION_STYLES[transition]) {
      this.settings.transitionStyle = transition;
    }
    const time = params.get("time");
    if (time) {
      const t = Number(time);
      if (Number.isFinite(t) && t >= 0 && this.motion) {
        this.motion.clock = t;
        this.dirty = true;
      }
    }
  }

  async toggleFullscreen() {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        throw new Error("Fullscreen is not supported in this browser.");
      }
    } catch (err) {
      this.ui?.announce(`Fullscreen unavailable: ${err?.message || err}`);
    }
  }

  setRecording(value) {
    this.recording = Boolean(value);
    this.perf.recording = this.recording;
    this.dirty = true;
  }

  // ---- Pointer, visibility ---------------------------------------------------

  _onPointerMove(event) {
    if (!this.ready) return;
    const p = clientToPortrait(event.clientX, event.clientY, this.cssW, this.cssH, this.aspect);
    const inside = p.u > -0.12 && p.u < 1.12 && p.v > -0.12 && p.v < 1.12;
    this.pointer.u = p.u;
    this.pointer.v = p.v;
    this.pointer.active = inside && this.playing;
  }

  _onPointerDown(event) {
    if (!this.ready || event.target !== this.canvas) return;
    if (typeof event.button === "number" && event.button !== 0) return;
    if (!this.playing) return;
    const p = clientToPortrait(event.clientX, event.clientY, this.cssW, this.cssH, this.aspect);
    if (p.u < -0.04 || p.u > 1.04 || p.v < -0.04 || p.v > 1.04) return;
    this.motion.addRipple(clamp01(p.u), clamp01(p.v));
    this.dirty = true;
  }

  _onPointerUp(event) {
    if (event.pointerType !== "mouse") this.pointer.active = false;
  }

  _onPointerLeave() {
    this.pointer.active = false;
  }

  _onVisibility() {
    this._lastFrameTs = 0;
  }
}

// ---- Boot -------------------------------------------------------------------
const appEl = document.getElementById("app");
const canvas = document.getElementById("stage");
const app = new HerApp(appEl, canvas);
window.__herApp = app;

app
  .init()
  .then(() => {
    app.ui = new Controls(app);
    app.ui.sync();
  })
  .catch((err) => {
    console.error(err);
    app.fail(err);
  });
