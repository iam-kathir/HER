import test from "node:test";
import assert from "node:assert/strict";
import { DENSITY_PROFILES, PRESETS } from "../../src/animation/timeline.js";
import { normalizeSettings, loadSettings, saveSettings, clearStoredSettings, SETTINGS_STORAGE_KEY, getPresets, savePreset, deletePreset, applyPreset, PRESET_STORAGE_KEY } from "../../src/core/settings.js";
import { formatSettingValue, isEditableTarget } from "../../src/ui/controls.js";

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("normalizeSettings falls back on junk and clamps out-of-range values", () => {
  assert.equal(normalizeSettings(null).densityProfile, "balanced");
  assert.equal(normalizeSettings({ densityProfile: "ultra" }).densityProfile, "balanced");
  assert.equal(normalizeSettings({ densityProfile: "high" }).densityProfile, "high");
  const clamped = normalizeSettings({ glow: 9, particleSize: 0.01, hair: "nope", breathing: -3, movement: 1.25, speed: NaN });
  assert.equal(clamped.glow, 2);
  assert.equal(clamped.particleSize, 0.5);
  assert.equal(clamped.hair, 1);
  assert.equal(clamped.breathing, 0);
  assert.equal(clamped.movement, 1.25);
  assert.equal(clamped.speed, 1);
});

test("save/load round-trips only persisted keys and tolerates corrupt storage", () => {
  const storage = fakeStorage();
  assert.deepEqual(Object.keys(DENSITY_PROFILES), ["performance", "balanced", "high"]);
  const settings = { ...normalizeSettings(null), glow: 1.5, densityProfile: "high", hair: 0.4, playing: false };
  saveSettings(settings, storage);
  const raw = JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY));
  assert.equal("playing" in raw, false);
  assert.deepEqual(loadSettings(storage), { ...normalizeSettings(null), glow: 1.5, densityProfile: "high", hair: 0.4 });

  clearStoredSettings(storage);
  assert.equal(storage.getItem(SETTINGS_STORAGE_KEY), null);
  assert.equal(loadSettings(storage).glow, 1);

  storage.setItem(SETTINGS_STORAGE_KEY, "{not json");
  assert.equal(loadSettings(storage).densityProfile, "balanced");
  assert.equal(loadSettings({ getItem() { throw new Error("denied"); } }).glow, 1);
  assert.doesNotThrow(() => saveSettings(settings, { setItem() { throw new Error("quota"); } }));
});

test("control helpers format values and detect editable targets", () => {
  assert.equal(formatSettingValue(1), "1.00×");
  assert.equal(formatSettingValue(0.25), "0.25×");
  assert.equal(isEditableTarget({ tagName: "INPUT" }), true);
  assert.equal(isEditableTarget({ tagName: "BUTTON" }), true);
  assert.equal(isEditableTarget({ tagName: "CANVAS" }), false);
  assert.equal(isEditableTarget(null), false);
});

test("PRESETS are defined with expected keys and structure", () => {
  assert.deepEqual(Object.keys(PRESETS).sort(), ["calm", "full", "gallery"]);
  for (const key of Object.keys(PRESETS)) {
    const p = PRESETS[key];
    assert.ok(p.label, `preset ${key} has label`);
    assert.ok(p.settings, `preset ${key} has settings`);
    assert.equal(typeof p.settings.densityProfile, "string");
    assert.ok(p.settings.densityProfile in DENSITY_PROFILES);
    for (const k of ["particleSize", "glow", "hair", "breathing", "movement", "speed"]) {
      assert.ok(Number.isFinite(p.settings[k]), `preset ${key}.${k} is finite`);
    }
  }
});

test("getPresets returns built-ins and merges custom presets from storage", () => {
  const storage = fakeStorage();
  const presets = getPresets(storage);
  assert.deepEqual(Object.keys(presets).sort(), ["calm", "full", "gallery"]);

  // Add a custom preset
  const customSettings = { densityProfile: "high", particleSize: 1.1, glow: 1.2, hair: 1.0, breathing: 1.0, movement: 1.0, speed: 1.0 };
  savePreset("custom1", { label: "Custom One", settings: customSettings }, storage);

  const merged = getPresets(storage);
  assert.ok("custom1" in merged);
  assert.equal(merged.custom1.label, "Custom One");
  assert.deepEqual(merged.custom1.settings, customSettings);

  // Built-ins still present
  assert.ok("gallery" in merged);
});

test("deletePreset only removes user presets, not built-ins", () => {
  const storage = fakeStorage();
  savePreset("user_preset", { label: "User", settings: { ...PRESETS.gallery.settings } }, storage);
  deletePreset("user_preset", storage);
  const presets = getPresets(storage);
  assert.equal("user_preset" in presets, false);

  // Try to delete built-in — should be ignored
  deletePreset("gallery", storage);
  const presets2 = getPresets(storage);
  assert.ok("gallery" in presets2);
  // Built-in should still have its original settings
  assert.deepEqual(presets2.gallery.settings, PRESETS.gallery.settings);
});

test("applyPreset merges preset settings into current settings with clamping", () => {
  const base = { densityProfile: "balanced", particleSize: 1.0, glow: 1.0, hair: 1.0, breathing: 1.0, movement: 1.0, speed: 1.0 };
  const result = applyPreset(base, PRESETS.full);
  assert.equal(result.densityProfile, "high");
  assert.equal(result.particleSize, 1.25);
  assert.equal(result.glow, 1.6);
  assert.equal(result.hair, 1.3);
  assert.equal(result.breathing, 1.2);
  assert.equal(result.movement, 1.1);
  assert.equal(result.speed, 1.1);

  // Invalid preset key returns unchanged
  assert.deepEqual(applyPreset(base, null), base);
  assert.deepEqual(applyPreset(base, {}), base);
});
