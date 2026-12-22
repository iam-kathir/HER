import test from "node:test";
import assert from "node:assert/strict";
import { DENSITY_PROFILES } from "../../src/animation/timeline.js";
import { normalizeSettings, loadSettings, saveSettings, clearStoredSettings, SETTINGS_STORAGE_KEY } from "../../src/core/settings.js";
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
