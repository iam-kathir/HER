// UI controls: settings panel, transport, keyboard shortcuts, chrome auto-hide
// and optional clip export. All state lives on `app`; this module only syncs DOM.
import { DENSITY_PROFILES, TRANSITION_STYLES } from "../animation/timeline.js";
import { ClipRecorder, mimeToExtension, pickRecorderMime } from "../export/recorder.js";
import { getPresets } from "../core/settings.js";

export const EXPORT_SECONDS = 10;
export const CHROME_IDLE_MS = 3200;

const RANGE_OUTPUTS = {
  speed: "out-speed",
  particleSize: "out-size",
  glow: "out-glow",
  hair: "out-hair",
  breathing: "out-breathing",
  movement: "out-movement",
  movementIntensity: "out-movement-intensity",
  windInfluence: "out-wind-influence",
};

const EDITABLE_TAGS = new Set(["INPUT", "SELECT", "TEXTAREA", "BUTTON", "OPTION"]);

export function isEditableTarget(target) {
  return Boolean(target && EDITABLE_TAGS.has(target.tagName));
}

export class Controls {
  constructor(app) {
    this.app = app;
    this.doc = document;
    this.appEl = app.appEl;
    this.panel = this.doc.getElementById("panel");
    this.panelOpen = false;
    this.exporting = false;
    this.recorder = null;
    this._idleTimer = 0;
    this._wake = this.wake.bind(this);

    this.el = {
      settingsBtn: this.doc.getElementById("btn-settings"),
      closeBtn: this.doc.getElementById("btn-close-panel"),
      playBtn: this.doc.getElementById("btn-play"),
      replayBtn: this.doc.getElementById("btn-replay"),
      fullscreenBtn: this.doc.getElementById("btn-fullscreen"),
      fullscreenLabel: this.doc.getElementById("fullscreen-label"),
      exportBtn: this.doc.getElementById("btn-export"),
      exportLabel: this.doc.getElementById("export-label"),
      exportStatus: this.doc.getElementById("export-status"),
      resetBtn: this.doc.getElementById("btn-reset"),
      density: this.doc.getElementById("set-density"),
      preset: this.doc.getElementById("set-preset"),
      transition: this.doc.getElementById("set-transition"),
      naturalMotion: this.doc.getElementById("set-natural-motion"),
      hairMotion: this.doc.getElementById("set-hair-motion"),
      breathingMotion: this.doc.getElementById("set-breathing-motion"),
      recBadge: this.doc.getElementById("rec-badge"),
      recText: this.doc.getElementById("rec-text"),
      srStatus: this.doc.getElementById("sr-status"),
    };

    this.ranges = [...this.doc.querySelectorAll('input[type="range"][data-setting]')];
    this.outputs = Object.fromEntries(
      Object.entries(RANGE_OUTPUTS).map(([key, id]) => [key, this.doc.getElementById(id)]),
    );

    this._bind();
    this.sync();
    this.wake();
  }

  _bind() {
    this.el.settingsBtn?.addEventListener("click", () => this.togglePanel());
    this.el.closeBtn?.addEventListener("click", () => this.setPanelOpen(false, { focusSettings: true }));
    this.el.playBtn?.addEventListener("click", () => this.app.togglePlay());
    this.el.replayBtn?.addEventListener("click", () => this.replay());
    this.el.fullscreenBtn?.addEventListener("click", () => this.app.toggleFullscreen());
    this.el.exportBtn?.addEventListener("click", () => this.toggleExport());
    this.el.resetBtn?.addEventListener("click", () => this.reset());
    this.el.density?.addEventListener("change", (e) => this._onInput(e.target));
    this.el.preset?.addEventListener("change", (e) => this._onPresetChange(e.target));
    this.el.transition?.addEventListener("change", (e) => this._onTransitionChange(e.target));
    this.el.naturalMotion?.addEventListener("change", (e) => this._onToggleChange(e.target));
    this.el.hairMotion?.addEventListener("change", (e) => this._onToggleChange(e.target));
    this.el.breathingMotion?.addEventListener("change", (e) => this._onToggleChange(e.target));

    for (const input of this.ranges) {
      input.addEventListener("input", (e) => this._onInput(e.target));
    }

    this.doc.addEventListener("fullscreenchange", () => {
      this.syncFullscreen();
      this.app.dirty = true;
      this.wake();
    });

    window.addEventListener("pointermove", this._wake, { passive: true });
    window.addEventListener("pointerdown", this._wake, { passive: true });
    window.addEventListener("keydown", (e) => this._onKeyDown(e));
  }

  _onTransitionChange(target) {
    const key = target?.value;
    if (!key) return;
    this.app.setTransitionStyle(key);
    this.wake();
  }

  _onToggleChange(target) {
    const key = target?.dataset?.setting;
    if (!key) return;
    this.app.updateSetting(key, target.checked);
    this.wake();
  }

  _onPresetChange(target) {
    const key = target?.value;
    if (!key) return;
    this.app.applyPreset(key);
    this.wake();
  }

  // ---- Panel ---------------------------------------------------------------

  togglePanel() {
    this.setPanelOpen(!this.panelOpen);
  }

  setPanelOpen(open, opts = {}) {
    if (!this.panel || open === this.panelOpen) return;
    this.panelOpen = open;
    this.panel.classList.toggle("open", open);
    this.panel.setAttribute("aria-hidden", String(!open));
    this.panel.inert = !open;
    this.el.settingsBtn?.setAttribute("aria-expanded", String(open));
    this.appEl.classList.toggle("panel-open", open);
    if (open) {
      clearTimeout(this._idleTimer);
      this.appEl.classList.remove("chrome-idle");
      this.el.closeBtn?.focus({ preventScroll: true });
    } else if (opts.focusSettings) {
      this.el.settingsBtn?.focus({ preventScroll: true });
      this.wake();
    }
  }

  // ---- Chrome auto-hide ------------------------------------------------------

  wake() {
    this.appEl.classList.remove("chrome-idle");
    clearTimeout(this._idleTimer);
    if (this.panelOpen || !this.app?.playing) return;
    this._idleTimer = setTimeout(() => {
      if (!this.panelOpen && this.app.playing && !this.panel.querySelector(":focus-within")) {
        this.appEl.classList.add("chrome-idle");
      }
    }, CHROME_IDLE_MS);
  }

  setChromeIdle(idle) {
    this.appEl.classList.toggle("chrome-idle", Boolean(idle));
    if (!idle) this.wake();
  }

  // ---- Settings inputs -------------------------------------------------------

  _onInput(target) {
    const key = target?.dataset?.setting;
    if (!key) return;
    this.app.updateSetting(key, key === "densityProfile" ? target.value : Number(target.value));
    this.wake();
  }

  // ---- Actions ---------------------------------------------------------------

  replay() {
    if (this.exporting) return;
    this.app.replay();
    this.announce("Replaying formation");
    this.wake();
  }

  reset() {
    if (this.exporting) return;
    this.app.resetSettings();
    this.sync();
    this.announce("Settings reset to defaults");
    this.wake();
  }

  async toggleExport() {
    if (this.exporting) return;
    if (!ClipRecorder.isSupported()) {
      this._setExportStatus("Clip export is not supported in this browser.", true);
      this.announce("Clip export is not supported in this browser");
      return;
    }
    const mimeType = pickRecorderMime((m) => MediaRecorder.isTypeSupported(m));
    if (!mimeType) {
      this._setExportStatus("This browser cannot record video (no supported format).", true);
      return;
    }
    const ext = mimeToExtension(mimeType);
    const format = ext === "mp4" ? "MP4" : "WebM";
    const detail = ext === "mp4" ? "H.264" : mimeType.includes("vp9") ? "VP9" : "VP8";

    this.exporting = true;
    this.syncExport();
    this._setExportStatus(`Recording a ${EXPORT_SECONDS}-second ${format} clip (${detail})…`);

    // Restart the opening sequence so the clip contains the full formation.
    this.setPanelOpen(false);
    this.app.replay();

    const recorder = new ClipRecorder(this.app.canvas, {
      duration: EXPORT_SECONDS,
      fps: 30,
      onProgress: (fraction, elapsedMs) => {
        const total = EXPORT_SECONDS;
        const sec = Math.min(total, Math.floor(elapsedMs / 1000));
        if (this.el.recText) this.el.recText.textContent = `Recording ${sec}s / ${total}s`;
        if (fraction >= 1) this.el.recText.textContent = "Saving…";
      },
    });
    this.recorder = recorder;

    try {
      await recorder.start();
      this.app.setRecording(true);
      if (this.el.recBadge) this.el.recBadge.hidden = false;
      if (this.el.recText) this.el.recText.textContent = `Recording 0s / ${EXPORT_SECONDS}s`;
      const result = await recorder.done;
      const filename = `her-living-led-portrait-${timestampForFile()}.${result.extension}`;
      downloadBlob(result.blob, filename);
      const mb = (result.bytes / 1_000_000).toFixed(1);
      this._setExportStatus(`Saved ${filename} (${mb} MB, ${format} ${detail}).`);
      this.announce(`Clip saved as ${format} file`);
    } catch (err) {
      this._setExportStatus(`Export failed: ${err?.message || err}`, true);
      this.announce("Export failed");
    } finally {
      this.app.setRecording(false);
      if (this.el.recBadge) this.el.recBadge.hidden = true;
      this.exporting = false;
      this.recorder = null;
      this.app.dirty = true;
      this.sync();
      this.wake();
    }
  }

  _setExportStatus(text, isError = false) {
    const el = this.el.exportStatus;
    if (!el) return;
    el.textContent = text;
    el.dataset.error = String(Boolean(isError));
  }

  announce(text) {
    const el = this.el.srStatus;
    if (!el) return;
    el.textContent = "";
    setTimeout(() => {
      el.textContent = text;
    }, 30);
  }

  // ---- Keyboard ---------------------------------------------------------------

  _onKeyDown(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key;
    const editable = isEditableTarget(e.target);

    if (key === "Escape") {
      if (this.panelOpen) {
        e.preventDefault();
        this.setPanelOpen(false, { focusSettings: true });
      }
      return;
    }
    if (key === "h" || key === "H") {
      if (editable && e.target.tagName !== "BUTTON") return;
      e.preventDefault();
      this.togglePanel();
      return;
    }
    if (editable) return;
    if (key === " " || e.code === "Space") {
      e.preventDefault();
      this.app.togglePlay();
      this.wake();
    } else if (key === "r" || key === "R") {
      e.preventDefault();
      this.replay();
    } else if (key === "f" || key === "F") {
      e.preventDefault();
      this.app.toggleFullscreen();
      this.wake();
    } else if (key === "e" || key === "E") {
      e.preventDefault();
      this.toggleExport();
    }
  }

  // ---- Sync DOM <- app state ---------------------------------------------------

  sync() {
    const app = this.app;
    const s = app.settings;
    this.appEl.dataset.playing = String(app.playing);

    if (this.el.playBtn) {
      const label = app.playing ? "Pause" : "Play";
      this.el.playBtn.setAttribute("aria-label", label);
      this.el.playBtn.title = `${label} (Space)`;
    }

    if (this.el.density) {
      if (this.el.density.value !== s.densityProfile) this.el.density.value = s.densityProfile;
      this.el.density.disabled = this.exporting;
      // Keep option labels in step with DENSITY_PROFILES counts.
      for (const option of this.el.density.options) {
        const profile = DENSITY_PROFILES[option.value];
        if (profile) option.textContent = `${profile.label} · ${profile.count.toLocaleString("en-US")}`;
      }
    }

    this.syncPreset();
    this.syncTransition();

    for (const input of this.ranges) {
      const key = input.dataset.setting;
      if (!(key in s)) continue;
      const value = s[key];
      if (Number(input.value) !== value) input.value = String(value);
      const min = Number(input.min);
      const max = Number(input.max);
      const pct = max > min ? ((Number(input.value) - min) / (max - min)) * 100 : 0;
      input.style.setProperty("--fill", `${pct.toFixed(2)}%`);
      const out = this.outputs[key];
      if (out) out.textContent = formatSettingValue(value);
      input.disabled = false;
      input.setAttribute("aria-valuetext", formatSettingValue(value));
    }

    // Sync checkboxes
    this._syncCheckbox("naturalMotion", s.naturalMotion);
    this._syncCheckbox("hairMotion", s.hairMotion);
    this._syncCheckbox("breathingMotion", s.breathingMotion);

    this.syncFullscreen();
    this.syncExport();
  }

  _syncCheckbox(key, value) {
    const el = this.el[key];
    if (!el) return;
    el.checked = Boolean(value);
    el.disabled = this.exporting;
  }

  syncTransition() {
    if (!this.el.transition) return;
    const currentOptions = [...this.el.transition.options].map(o => o.value);
    const styleKeys = Object.keys(TRANSITION_STYLES);

    // Add missing options
    for (const key of styleKeys) {
      if (!currentOptions.includes(key)) {
        const opt = document.createElement("option");
        opt.value = key;
        opt.textContent = TRANSITION_STYLES[key].label;
        this.el.transition.appendChild(opt);
      }
    }

    if (this.el.transition.value !== this.app.settings.transitionStyle) {
      this.el.transition.value = this.app.settings.transitionStyle;
    }
    this.el.transition.disabled = this.exporting;
  }

  syncPreset() {
    if (!this.el.preset) return;
    const presets = getPresets();
    const currentOptions = [...this.el.preset.options].map(o => o.value);
    const presetKeys = Object.keys(presets);

    // Add missing options
    for (const key of presetKeys) {
      if (!currentOptions.includes(key)) {
        const opt = document.createElement("option");
        opt.value = key;
        opt.textContent = presets[key].label;
        this.el.preset.appendChild(opt);
      }
    }

    // Select the preset that best matches current settings (optional)
    // For now, just ensure the select reflects the density profile if it matches a preset
    for (const key of presetKeys) {
      const preset = presets[key];
      if (preset.settings.densityProfile === this.app.settings.densityProfile) {
        if (this.el.preset.value !== key) this.el.preset.value = key;
        break;
      }
    }
    this.el.preset.disabled = this.exporting;
  }

  syncFullscreen() {
    const active = Boolean(this.doc.fullscreenElement);
    const btn = this.el.fullscreenBtn;
    if (btn) btn.setAttribute("aria-pressed", String(active));
    if (this.el.fullscreenLabel) this.el.fullscreenLabel.textContent = active ? "Exit fullscreen" : "Fullscreen";
  }

  syncExport() {
    const btn = this.el.exportBtn;
    if (!btn) return;
    btn.disabled = this.exporting;
    btn.setAttribute("aria-busy", String(this.exporting));
    if (this.el.exportLabel) this.el.exportLabel.textContent = this.exporting ? "Recording…" : "Export clip";
    if (this.el.recBadge) this.el.recBadge.hidden = !this.exporting || !this.app.recording;
  }
}

export function formatSettingValue(value) {
  return `${Number(value).toFixed(2)}×`;
}

function timestampForFile(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
