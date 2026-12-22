import test from "node:test";
import assert from "node:assert/strict";
import { processPortrait, sampleTone } from "../../src/core/image-processor.js";
import { makeFixture } from "./fixture.mjs";

test("processPortrait produces a normalized tone field and stats over masked cells", () => {
  const { blueprint, channels } = makeFixture();
  const portrait = processPortrait(blueprint);
  const n = blueprint.width * blueprint.height;
  assert.equal(portrait.tone.length, n);
  let inside = 0;
  let sum = 0;
  let max = 0;
  for (let i = 0; i < n; i++) {
    assert.ok(portrait.tone[i] >= 0 && portrait.tone[i] <= 1);
    if (channels.mask[i] > 0.25 * 255) {
      inside++;
      sum += portrait.tone[i];
      max = Math.max(max, portrait.tone[i]);
    }
  }
  assert.equal(portrait.stats.insideCells, inside);
  assert.ok(inside > 0);
  assert.ok(Math.abs(portrait.stats.meanTone - sum / inside) < 1e-9);
  assert.ok(Math.abs(portrait.stats.peakTone - max) < 1e-9);
  assert.ok(portrait.stats.percentileHigh > portrait.stats.percentileLow);
});

test("percentile stretch ignores outlier luminance and localContrast is optional", () => {
  const { blueprint, channels } = makeFixture();
  const base = processPortrait(blueprint, { localContrast: 0 });
  const outlierBlueprint = {
    ...blueprint,
    channels: { ...channels, luminance: Uint8Array.from(channels.luminance) },
  };
  // One pure-white masked pixel must not move the p97 clamp.
  const idx = channels.mask.findIndex((m) => m > 0);
  outlierBlueprint.channels.luminance[idx] = 255;
  const outlier = processPortrait(outlierBlueprint, { localContrast: 0 });
  assert.equal(outlier.stats.percentileLow, base.stats.percentileLow);
  assert.ok(outlier.stats.percentileHigh <= 255);

  const withContrast = processPortrait(blueprint, { localContrast: 0.32 });
  const inside = [];
  for (let i = 0; i < channels.mask.length && inside.length < 40; i++) if (channels.mask[i] > 64) inside.push(i);
  assert.ok(inside.some((i) => Math.abs(withContrast.tone[i] - base.tone[i]) > 1e-3));
  for (let i = 0; i < withContrast.tone.length; i++) {
    assert.ok(withContrast.tone[i] >= 0 && withContrast.tone[i] <= 1);
  }
});

test("sampleTone bilinearly interpolates cell centres and clamps at the edges", () => {
  const portrait = { width: 2, height: 2, tone: Float32Array.from([0, 1, 0.5, 0.25]) };
  assert.equal(sampleTone(portrait, 0.25, 0.25), 0);
  assert.ok(Math.abs(sampleTone(portrait, 0.375, 0.375) - 0.296875) < 1e-6);
  assert.equal(sampleTone(portrait, -1, -1), 0);
  assert.ok(Math.abs(sampleTone(portrait, 5, 5) - 0.25) < 0.002);
});
