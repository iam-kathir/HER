import test from "node:test";
import assert from "node:assert/strict";
import { DENSITY_PROFILES, TIMELINE } from "../../src/animation/timeline.js";
import { generateParticles, REGION, ACCESSORY_QUOTA_SHARE, mulberry32 } from "../../src/particles/particle-system.js";
import { makeFixture } from "./fixture.mjs";

const fixture = makeFixture();

test("particle generation is deterministic for the same seed and blueprint", () => {
  const a = generateParticles(fixture.portrait, fixture.manifest, { count: 1200 });
  const b = generateParticles(fixture.portrait, fixture.manifest, { count: 1200 });
  for (const key of ["u", "v", "brightness", "start", "dur", "spawnU", "spawnV", "hairPhase1", "rootW"]) {
    assert.deepEqual(Buffer.from(a[key].buffer), Buffer.from(b[key].buffer), key);
  }
  assert.deepEqual(a.regionCounts, b.regionCounts);
  assert.equal(a.seed, 20261221);

  const otherSeed = generateParticles(fixture.portrait, { ...fixture.manifest, seed: 7 }, { count: 1200 });
  assert.notDeepEqual(Buffer.from(a.u.buffer), Buffer.from(otherSeed.u.buffer));
});

test("density profiles map to the documented particle counts", () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(DENSITY_PROFILES).map(([k, v]) => [k, v.count])),
    { performance: 5500, balanced: 11000, high: 18000 },
  );
});

test("accessory quota is reserved and every particle stays inside the portrait", () => {
  for (const count of [600, 2400]) {
    const P = generateParticles(fixture.portrait, fixture.manifest, { count });
    assert.equal(P.count, count);
    assert.equal(P.regionCounts.reduce((s, n) => s + n, 0), count);
    const expectedQuota = Math.min(count, Math.max(24, Math.round(count * ACCESSORY_QUOTA_SHARE)));
    assert.equal(P.accessoryCount, expectedQuota);
    assert.equal(P.regionCounts[REGION.accessory], expectedQuota);
    assert.equal(P.accessoryCount, P.regionCounts[REGION.accessory]);
    for (let i = 0; i < count; i++) {
      assert.ok(P.u[i] > 0 && P.u[i] < 1);
      assert.ok(P.v[i] > 0 && P.v[i] < 1);
      assert.ok(P.brightness[i] >= 0.1 && P.brightness[i] <= 1);
      assert.ok(P.start[i] >= TIMELINE.formStart && P.start[i] <= TIMELINE.formStart + TIMELINE.formStartSpan + 1e-6);
      assert.ok(P.dur[i] >= TIMELINE.formDurMin && P.dur[i] <= TIMELINE.formDurMax);
    }
    // Accessory particles keep a minimum LED brightness so flowers never vanish.
    for (let i = 0; i < count; i++) {
      if (P.region[i] === REGION.accessory) assert.ok(P.brightness[i] >= 0.35);
    }
    // Every accessory particle sampled an accessory cell of the blueprint.
    for (let i = 0; i < count; i++) {
      if (P.region[i] !== REGION.accessory) continue;
      const col = Math.min(fixture.portrait.width - 1, Math.floor(P.u[i] * fixture.portrait.width));
      const row = Math.min(fixture.portrait.height - 1, Math.floor(P.v[i] * fixture.portrait.height));
      assert.equal(fixture.channels.region[row * fixture.portrait.width + col], REGION.accessory);
    }
  }
});

test("hair roots stay anchored while loose ends carry the sway weight", () => {
  const P = generateParticles(fixture.portrait, fixture.manifest, { count: 3000 });
  const hairs = [];
  for (let i = 0; i < P.count; i++) if (P.region[i] === REGION.hair) hairs.push({ v: P.v[i], rootW: P.rootW[i] });
  assert.ok(hairs.length > 100);
  hairs.sort((a, b) => a.v - b.v);
  const q = Math.floor(hairs.length / 4);
  const avg = (arr) => arr.reduce((s, h) => s + h.rootW, 0) / arr.length;
  const top = avg(hairs.slice(0, q));
  const bottom = avg(hairs.slice(-q));
  assert.ok(bottom > top * 1.2, `expected loose hair ends to sway more (top ${top}, bottom ${bottom})`);
  for (let i = 0; i < P.count; i++) {
    if (P.region[i] !== REGION.hair) assert.equal(P.rootW[i], 0);
  }
});

test("mulberry32 is a deterministic uint32 PRNG", () => {
  const a = mulberry32(42);
  const b = mulberry32(42);
  for (let i = 0; i < 20; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
});
