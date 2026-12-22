// Loads the private numeric portrait blueprint (manifest.json + fields.bin).
// The browser only ever receives numeric fields; the source photograph never
// enters the web root and is never fetched, decoded or rendered here.

export const PORTRAIT_BASE = "assets/portrait/";

const REQUIRED_CHANNELS = ["luminance", "mask", "hair", "accessory", "region"];

async function fetchChecked(url) {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(
      `Portrait blueprint not found (${url} → HTTP ${res.status}). ` +
        "Run `npm run build:blueprint` from web/ to build it from the local photograph."
    );
  }
  return res;
}

async function sha256Hex(buffer) {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function decodeBlueprint(manifest, buffer) {
  const field = manifest?.field;
  if (!field || !Number.isInteger(field.width) || !Number.isInteger(field.height)) {
    throw new Error("Blueprint manifest is missing field dimensions.");
  }
  const n = field.width * field.height;
  if (buffer.byteLength !== n * REQUIRED_CHANNELS.length) {
    throw new Error(
      `Blueprint fields.bin size mismatch: got ${buffer.byteLength} bytes, expected ${n * REQUIRED_CHANNELS.length}.`
    );
  }
  const bytes = new Uint8Array(buffer);
  const channels = {};
  for (const ch of field.channels) {
    if (!REQUIRED_CHANNELS.includes(ch.name)) continue;
    if (ch.offset < 0 || ch.offset + n > bytes.length) {
      throw new Error(`Blueprint channel ${ch.name} is out of range.`);
    }
    channels[ch.name] = bytes.subarray(ch.offset, ch.offset + n);
  }
  for (const name of REQUIRED_CHANNELS) {
    if (!channels[name]) throw new Error(`Blueprint is missing channel "${name}".`);
  }
  return {
    manifest,
    width: field.width,
    height: field.height,
    channels,
  };
}

export async function loadBlueprint(baseUrl = PORTRAIT_BASE) {
  const manifestRes = await fetchChecked(baseUrl + "manifest.json");
  const manifest = await manifestRes.json();
  const binName = manifest.field?.binary || "fields.bin";
  const binRes = await fetchChecked(baseUrl + binName);
  const buffer = await binRes.arrayBuffer();
  const blueprint = decodeBlueprint(manifest, buffer);

  // Integrity check if the manifest declares a hash (crypto.subtle needs localhost/https).
  const expected = manifest.field?.sha256;
  if (expected) {
    const actual = await sha256Hex(buffer);
    if (actual && actual !== expected) {
      throw new Error("Blueprint fields.bin failed its SHA-256 integrity check. Rebuild it.");
    }
    blueprint.integrity = actual ? "verified" : "unverified";
  }
  return blueprint;
}
