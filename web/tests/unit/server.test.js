import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "../../server.js";

const WEB_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function withServer(fn) {
  const server = createStaticServer(WEB_ROOT);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("static server serves the app shell and modules from the web root", async () => {
  await withServer(async (base) => {
    const index = await fetch(base + "/");
    assert.equal(index.status, 200);
    assert.match(index.headers.get("content-type"), /text\/html/);
    assert.equal(index.headers.get("cache-control"), "no-store");
    assert.equal(index.headers.get("x-content-type-options"), "nosniff");
    const html = await index.text();
    assert.match(html, /HER — A Living LED Portrait/);
    assert.ok(!/\.jpe?g|\.png|HER\.jpeg/i.test(html));

    const main = await fetch(base + "/src/main.js");
    assert.equal(main.status, 200);
    assert.match(main.headers.get("content-type"), /javascript/);

    const head = await fetch(base + "/index.html", { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
  });
});

test("static server refuses traversal, non-GET methods and absent files", async () => {
  await withServer(async (base) => {
    const post = await fetch(base + "/", { method: "POST" });
    assert.equal(post.status, 405);
    assert.equal(post.headers.get("allow"), "GET, HEAD");

    const missing = await fetch(base + "/does-not-exist.js");
    assert.equal(missing.status, 404);

    const bad = await fetch(base + "/%E0%A4%A");
    assert.equal(bad.status, 400);

    // The private source photograph lives outside web/, so these never resolve.
    for (const p of ["/assets/source/HER.jpeg", "/../assets/source/HER.jpeg", "/..%2fassets%2fsource%2fHER.jpeg", "/%2e%2e/%2e%2e/assets/source/HER.jpeg"]) {
      const res = await fetch(base + p);
      assert.ok([403, 404].includes(res.status), `${p} -> ${res.status}`);
      assert.ok(!/image\/jpeg/.test(res.headers.get("content-type") || ""));
    }

    // Only the numeric blueprint may exist under assets/portrait; no image types are mapped at all.
    const manifest = await fetch(base + "/assets/portrait/manifest.json");
    assert.ok([200, 404].includes(manifest.status));
    if (manifest.status === 200) assert.match(manifest.headers.get("content-type"), /application\/json/);
  });
});
