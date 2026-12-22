// Unit tests for eye-motion.js
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeEyeCells, getEyeGeometry, EYE } from "../../src/animation/eye-motion.js";

describe("eye-motion", () => {
  it("exports eye geometry for synthetic fixtures", () => {
    const geom = getEyeGeometry();
    assert.ok(geom.left && geom.right);
    assert.ok(typeof geom.left.cx === "number");
    assert.ok(typeof geom.left.cy === "number");
    assert.ok(typeof geom.left.rx === "number");
    assert.ok(typeof geom.left.ry === "number");
    assert.ok(geom.left.cx < geom.right.cx); // left eye is left of right eye
  });

  it("computeEyeCells is no-op when manifest.eyes is empty array (HER back-view)", () => {
    const mockParticles = { count: 100, u: new Float32Array(100), v: new Float32Array(100), region: new Uint8Array(100) };
    const manifest = { eyes: [] };
    // Should not throw and should return early
    assert.doesNotThrow(() => computeEyeCells(mockParticles, manifest, 1.0));
  });

  it("computeEyeCells is no-op when manifest.eyes is missing", () => {
    const mockParticles = { count: 100 };
    const manifest = {};
    assert.doesNotThrow(() => computeEyeCells(mockParticles, manifest, 1.0));
  });

  it("EYE constant has expected structure", () => {
    assert.ok(EYE.left && EYE.right);
    assert.ok(EYE.left.cx > 0 && EYE.left.cx < 1);
    assert.ok(EYE.right.cx > 0 && EYE.right.cx < 1);
    assert.ok(EYE.left.cy > 0 && EYE.left.cy < 1);
    assert.ok(EYE.left.rx > 0 && EYE.left.ry > 0);
  });
});