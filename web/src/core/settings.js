// Settings persistence (localStorage only; nothing is sent anywhere).
import { DEFAULT_SETTINGS, DENSITY_PROFILES, SETTING_LIMITS, PRESETS, TRANSITION_STYLES } from "../animation/timeline.js";

export const SETTINGS_STORAGE_KEY = "her.settings.v2";
export const PRESET_STORAGE_KEY = "her.presets.v2";
const PERSISTED_KEYS = [
  "densityProfile", "particleSize", "glow", "hair", "breathing", "movement", "speed",
  "transitionStyle", "naturalMotion", "hairMotion", "breathingMotion", "movementIntensity", "windInfluence",
];

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function normalizeSettings(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== "object") return out;
  if (typeof raw.densityProfile === "string" && raw.densityProfile in DENSITY_PROFILES) {
    out.densityProfile = raw.densityProfile;
  }
  for (const key of Object.keys(SETTING_LIMITS)) {
    const value = Number(raw[key]);
    if (!Number.isFinite(value)) continue;
    const [lo, hi] = SETTING_LIMITS[key];
    out[key] = Math.min(hi, Math.max(lo, value));
  }
  if (typeof raw.transitionStyle === "string" && raw.transitionStyle in TRANSITION_STYLES) {
    out.transitionStyle = raw.transitionStyle;
  }
  if (typeof raw.naturalMotion === "boolean") out.naturalMotion = raw.naturalMotion;
  if (typeof raw.hairMotion === "boolean") out.hairMotion = raw.hairMotion;
  if (typeof raw.breathingMotion === "boolean") out.breathingMotion = raw.breathingMotion;
  if (typeof raw.playing === "boolean") out.playing = raw.playing;
  return out;
}

export function loadSettings(storage = defaultStorage()) {
  try {
    const text = storage?.getItem(SETTINGS_STORAGE_KEY);
    return normalizeSettings(text ? JSON.parse(text) : null);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings, storage = defaultStorage()) {
  try {
    if (!storage) return;
    const payload = {};
    for (const key of PERSISTED_KEYS) payload[key] = settings[key];
    storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Private mode / storage full: settings simply stay session-only.
  }
}

export function clearStoredSettings(storage = defaultStorage()) {
  try {
    storage?.removeItem(SETTINGS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getPresets(storage = defaultStorage()) {
  try {
    const text = storage?.getItem(PRESET_STORAGE_KEY);
    if (text) {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object") return { ...PRESETS, ...parsed };
    }
  } catch {
    // ignore
  }
  // Return a shallow copy to prevent mutation of the built-in PRESETS constant
  return { ...PRESETS };
}

export function savePreset(key, settings, storage = defaultStorage()) {
  try {
    if (!storage) return;
    const presets = getPresets(storage);
    presets[key] = { label: settings.label ?? key, settings: { ...settings.settings ?? settings } };
    storage.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore
  }
}

export function deletePreset(key, storage = defaultStorage()) {
  try {
    if (!storage) return;
    const presets = getPresets(storage);
    if (key in presets && !(key in PRESETS)) {
      delete presets[key];
      storage.setItem(PRESET_STORAGE_KEY, JSON.stringify(presets));
    }
  } catch {
    // ignore
  }
}

export function applyPreset(settings, preset) {
  if (!preset || !preset.settings) return settings;
  const out = { ...settings };
  if (typeof preset.settings.densityProfile === "string" && preset.settings.densityProfile in DENSITY_PROFILES) {
    out.densityProfile = preset.settings.densityProfile;
  }
  for (const key of Object.keys(SETTING_LIMITS)) {
    const value = Number(preset.settings[key]);
    if (!Number.isFinite(value)) continue;
    const [lo, hi] = SETTING_LIMITS[key];
    out[key] = Math.min(hi, Math.max(lo, value));
  }
  return out;
}
