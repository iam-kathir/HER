import test from "node:test";
import assert from "node:assert/strict";
import { TIMELINE } from "../../src/animation/timeline.js";
import { generateParticles, REGION } from "../../src/particles/particle-system.js";
import { PortraitMotion, RIPPLE_LIFETIME } from "../../src/animation/motion.js";
import { makeFixture } from "./fixture.mjs";

const fixture = makeFixture();

function setup(count = 2500, options = {}) {
  const P = generateParticles(fixture.portrait, fixture.manifest, { count });
  const M = new PortraitMotion(P, fixture.manifest, options);
  return { P, M };
}

const params = (over = {}) => ({ hair: 0, breathing: 0, movement: 0, ...over });

function meanShift(M, t, p, pred, pointer = null) {
  const a = Float32Array.from(M.computeAt(t, p, pointer));
  const b = Float32Array.from(M.computeAt(t + 0.35, p, pointer));
  let sum = 0;
  let n = 0;
  const A = M.particles.aspect;
  for (let i = 0; i < M.count; i++) {
    if (!pred(M.particles, i)) continue;
    const o = i * 4;
    if (a[o + 2] <= 0 || b[o + 2] <= 0) continue;
    sum += Math.hypot((b[o] - a[o]) * A, b[o + 1] - a[o + 1]);
    n++;
  }
  return n ? sum / n : 0;
}

test("opening sequence: darkness, awakening, formation, completion", () => {
  const { P, M } = setup();
  // A — complete darkness before awakening.
  M.computeAt(0.3, params());
  let lit = 0;
  for (let i = 0; i < P.count; i++) if (M.data[i * 4 + 2] > 0) lit++;
  assert.equal(lit, 0);

  // B — awakening motes appear and drift before formation.
  M.computeAt(1.6, params());
  let awake = 0;
  for (let i = 0; i < P.count; i++) if (M.data[i * 4 + 2] > 0 && M.data[i * 4] > 0) awake++;
  assert.ok(awake > 0, "expected drifting motes after awakening starts");

  // C — centre-outward: inner particles start arriving before outer ones.
  const mid = TIMELINE.formStart + TIMELINE.formStartSpan * 0.55;
  M.computeAt(mid, params());
  let innerFormed = 0, outerFormed = 0, innerTotal = 0, outerTotal = 0;
  for (let i = 0; i < P.count; i++) {
    if (M.data[i * 4 + 2] <= 0) continue;
    const d = Math.hypot(P.u[i] - P.centroid.x, P.v[i] - P.centroid.y);
    const landed = Math.hypot(M.data[i * 4] - P.u[i], M.data[i * 4 + 1] - P.v[i]) < 0.004;
    if (d < 0.12) { innerTotal++; if (landed) innerFormed++; } else if (d > 0.3) { outerTotal++; if (landed) outerFormed++; }
  }
  assert.ok(innerTotal > 0 && outerTotal > 0);
  assert.ok(innerFormed / innerTotal > outerFormed / outerTotal, "inner particles should settle before outer ones");

  // D — complete formation: every particle reaches its exact target.
  const settledAt = TIMELINE.completeAt + 1.2;
  M.computeAt(settledAt, params());
  for (let i = 0; i < P.count; i++) {
    const o = i * 4;
    assert.ok(Math.abs(M.data[o] - P.u[i]) < 1e-4, `particle ${i} u settled`);
    assert.ok(Math.abs(M.data[o + 1] - P.v[i]) < 1e-4, `particle ${i} v settled`);
    const shim = 1 + P.shimmerAmp[i] * Math.sin(P.shimmerFreq[i] * settledAt + P.shimmerPhase[i]);
    assert.ok(Math.abs(M.data[o + 2] - P.brightness[i] * shim) < 1e-3);
    assert.equal(M.data[o + 3], P.sizeVar[i]);
  }
});

test("living motion: zero intensities keep the settled portrait exactly still", () => {
  const { P, M } = setup();
  M.computeAt(12, params());
  const ref = Float32Array.from(M.data);
  M.computeAt(12.4, params());
  for (let i = 0; i < P.count; i++) {
    assert.ok(Math.abs(M.data[i * 4] - ref[i * 4]) < 1e-6);
    assert.ok(Math.abs(M.data[i * 4 + 1] - ref[i * 4 + 1]) < 1e-6);
  }
});

test("hair breeze moves hair far more than clothing or flowers, and scales with the hair setting", () => {
  const { P, M } = setup();
  const isHair = (p, i) => p.region[i] === REGION.hair;
  const isCloth = (p, i) => p.region[i] === REGION.clothing;
  const isFlower = (p, i) => p.region[i] === REGION.accessory;

  const hair1 = meanShift(M, 10, params({ hair: 1 }), isHair);
  const cloth1 = meanShift(M, 10, params({ hair: 1 }), isCloth);
  const flower1 = meanShift(M, 10, params({ hair: 1 }), isFlower);
  assert.ok(hair1 > cloth1 * 3, `hair ${hair1} should clearly out-move clothing ${cloth1}`);
  assert.ok(hair1 > flower1 * 2, `hair ${hair1} should clearly out-move flowers ${flower1}`);
  assert.ok(flower1 > 0, "flowers stay attached but move slightly with the hair");

  const hair0 = meanShift(M, 10, params({ hair: 0 }), isHair);
  const flower0 = meanShift(M, 10, params({ hair: 0 }), isFlower);
  assert.ok(hair0 < 1e-7, "hair=0 removes hair sway");
  assert.ok(flower0 < 1e-7, "hair=0 removes flower sway");

  const hair2 = meanShift(M, 10, params({ hair: 2 }), isHair);
  assert.ok(hair2 > hair1 * 1.7, "hair=2 should roughly double the sway");
});

test("breathing and 2.5D head movement are independent and controllable", () => {
  const { P, M } = setup();
  const isCloth = (p, i) => p.region[i] === REGION.clothing;
  const isHead = (p, i) => p.region[i] === REGION.accessory || p.region[i] === REGION.hair;

  const breathLow = meanShift(M, 10, params({ breathing: 0.5 }), isCloth);
  const breathHigh = meanShift(M, 10, params({ breathing: 2 }), isCloth);
  assert.ok(breathHigh > breathLow * 3, "breathing intensity should scale torso motion");
  assert.equal(meanShift(M, 10, params({ breathing: 0 }), isCloth), 0);

  const headLow = meanShift(M, 10, params({ movement: 0.5 }), isHead);
  const headHigh = meanShift(M, 10, params({ movement: 2 }), isHead);
  assert.ok(headHigh > headLow * 3, "movement intensity should scale head motion");
  assert.equal(meanShift(M, 10, params({ movement: 0 }), isHead), 0);
});

test("reduced motion damps living displacement", () => {
  const normal = setup(1200, {});
  const reduced = setup(1200, { reducedMotion: true });
  const isHair = (p, i) => p.region[i] === REGION.hair;
  const a = meanShift(normal.M, 10, params({ hair: 1 }), isHair);
  const b = meanShift(reduced.M, 10, params({ hair: 1 }), isHair);
  assert.ok(Math.abs(b / a - 0.55) < 0.03, `expected ~0.55× displacement, got ${b / a}`);
});

test("pointer light boosts nearby particles and ripples expand then expire", () => {
  const { P, M } = setup(1500);
  const i = Math.floor(P.count / 2);
  const u = P.u[i], v = P.v[i];
  const o = i * 4;

  M.computeAt(12, params());
  const base = M.data[o + 2];
  M.computeAt(12, params(), { u, v, active: true });
  assert.ok(M.data[o + 2] > base * 1.2, "active pointer boosts nearby particles");
  M.computeAt(12, params(), { u, v, active: false });
  assert.ok(Math.abs(M.data[o + 2] - base) < 1e-6, "inactive pointer has no effect");

  M.reset();
  assert.equal(M.clock, 0);
  assert.equal(M.ripples.length, 0);
  M.addRipple(u, v);
  M.addRipple(u, v);
  M.addRipple(u, v);
  M.addRipple(u, v);
  assert.equal(M.ripples.length, 3, "ripples are capped at three");

  for (let k = 0; k < 4; k++) M.addRipple(u, v);
  M.computeAt(12, params());
  const plain = Float32Array.from(M.data);
  M.clock = 12;
  M.ripples = [{ u, v, t0: 12 - 0.4 }];
  M.computeAt(12, params());
  let boosted = 0;
  for (let j = 0; j < P.count; j++) if (M.data[j * 4 + 2] > plain[j * 4 + 2] * 1.05) boosted++;
  assert.ok(boosted > 0, "a young ripple brightens a ring of particles");

  M.ripples = [{ u, v, t0: 12 - RIPPLE_LIFETIME - 0.1 }];
  M.update(0.016, params(), null);
  assert.equal(M.ripples.length, 0, "update prunes expired ripples");
});
