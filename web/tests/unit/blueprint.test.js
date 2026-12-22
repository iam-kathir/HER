import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { decodeBlueprint, loadBlueprint } from "../../src/core/blueprint.js";

const CHANNELS = ["luminance", "mask", "hair", "accessory", "region"];

function makeManifest(n, extra = {}) {
  return {
    field: {
      width: 4,
      height: 3,
      binary: "fields.bin",
      channels: CHANNELS.map((name, idx) => ({ name, offset: idx * 12 })),
      ...extra,
    },
  };
}

function makeBuffer(byteAt = (channel, i) => channel * 10 + i) {
  const buf = new Uint8Array(60);
  for (let ch = 0; ch < 5; ch++) for (let i = 0; i < 12; i++) buf[ch * 12 + i] = byteAt(ch, i);
  return buf.buffer;
}

test("decodeBlueprint slices the five channels from the right offsets", () => {
  const bp = decodeBlueprint(makeManifest(), makeBuffer());
  assert.equal(bp.width, 4);
  assert.equal(bp.height, 3);
  for (let ch = 0; ch < 5; ch++) {
    const view = bp.channels[CHANNELS[ch]];
    assert.equal(view.length, 12);
    assert.equal(view[0], ch * 10);
    assert.equal(view[11], ch * 10 + 11);
  }
});

test("decodeBlueprint rejects wrong byte length, missing channels and out-of-range offsets", () => {
  assert.throws(() => decodeBlueprint(makeManifest(), new ArrayBuffer(59)), /size mismatch/);
  const missing = makeManifest();
  missing.field.channels = missing.field.channels.slice(0, 4);
  assert.throws(() => decodeBlueprint(missing, makeBuffer()), /missing channel "region"/);
  const oob = makeManifest();
  oob.field.channels[4].offset = 50;
  assert.throws(() => decodeBlueprint(oob, makeBuffer()), /out of range/);
  assert.throws(() => decodeBlueprint({}, makeBuffer()), /missing field dimensions/);
});

test("loadBlueprint verifies the SHA-256 when the manifest declares one", async () => {
  const buffer = makeBuffer();
  const sha256 = createHash("sha256").update(Buffer.from(buffer)).digest("hex");
  const manifest = makeManifest(12, { sha256 });

  const responses = {
    "base/manifest.json": { ok: true, status: 200, json: async () => manifest },
    "base/fields.bin": { ok: true, status: 200, arrayBuffer: async () => buffer },
  };
  const realFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    const key = Object.keys(responses).find((k) => url.endsWith(k));
    if (!key) return { ok: false, status: 404 };
    return responses[key];
  };
  try {
    const bp = await loadBlueprint("base/");
    assert.equal(bp.integrity, "verified");
    assert.deepEqual(calls, ["base/manifest.json", "base/fields.bin"]);

    manifest.field.sha256 = "0".repeat(64);
    await assert.rejects(loadBlueprint("base/"), /SHA-256 integrity check/);

    await assert.rejects(loadBlueprint("missing/"), /Portrait blueprint not found/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
