// Settings persistence (localStorage only; nothing is sent anywhere).
import { DEFAULT_SETTINGS, DENSITY_PROFILES, SETTING_LIMITS } from "../animation/timeline.js";

export const SETTINGS_STORAGE_KEY = "her.settings.v2";
const PERSISTED_KEYS = ["densityProfile", "particleSize", "glow", "hair", "breathing", "movement", "speed"];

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
