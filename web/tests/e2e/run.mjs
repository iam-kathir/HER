// HER — A Living LED Portrait: end-to-end verification in real Chrome.
// Boots its own static server on an ephemeral port, drives the installed Chrome
// through playwright-core, verifies privacy/network, every control's real
// effect, renders frozen frames for pixel checks, exports a clip and measures
// performance. Artifacts go to ../output/v2/ (screenshots, export, reports).
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createStaticServer } from "../../server.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(HERE, "../..");
const REPO_ROOT = path.resolve(WEB_ROOT, "..");
const OUT_DIR = path.join(REPO_ROOT, "output", "v2");
const SHOT_DIR = path.join(OUT_DIR, "screenshots");
const EXPORT_DIR = path.join(OUT_DIR, "export");
fs.mkdirSync(SHOT_DIR, { recursive: true });
fs.mkdirSync(EXPORT_DIR, { recursive: true });

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].filter(Boolean);
const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!chromePath) {
  console.error("No Chrome/Edge executable found. Set CHROME_PATH.");
  process.exit(1);
}

const results = [];
let currentGroup = "";
function group(name) {
  currentGroup = name;
  console.log(`\n— ${name} —`);
}
async function check(name, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    results.push({ group: currentGroup, name, ok: true, ms: Date.now() - started, note: note ?? null });
    console.log(`  ✓ ${name}${note ? ` — ${typeof note === "string" ? note : JSON.stringify(note)}` : ""}`);
  } catch (err) {
    results.push({ group: currentGroup, name, ok: false, ms: Date.now() - started, error: String(err?.stack || err).split("\n").slice(0, 6).join("\n") });
    console.log(`  ✗ ${name}\n    ${String(err?.message || err).split("\n").join("\n    ")}`);
  }
}

const server = createStaticServer(WEB_ROOT);
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
const BASE = `http://127.0.0.1:${port}/`;

const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"],
});
const browserVersion = browser.version();

// ---------------------------------------------------------------------------
// Shared in-page helpers (self-contained functions passed to evaluate)
// ---------------------------------------------------------------------------

// Renders a frozen frame at time t and measures canvas luminance, overall and
// inside the jasmine-garland bounding box. Returns raw pixel statistics.
function pageFrameStats({ t, overrides }) {
  const a = window.__herApp;
  a.playing = false;
  a.motion.clock = t;
  a.motion.ripples.length = 0;
  a.pointer.active = false;
  const params = {
    hair: a.settings.hair,
    breathing: a.settings.breathing,
    movement: a.settings.movement,
    ...(overrides || {}),
  };
  a.motion.computeAt(t, params, null);
  a.renderer.render(a.motion.data, a.motion.count, {
    particleSize: a.settings.particleSize,
    glow: a.settings.glow,
    exposure: 1,
  });
  const r = a.renderer;
  const c = a.canvas;
  const w = c.width;
  const h = c.height;
  let px;
  let flip = false;
  if (r.gl) {
    const gl = r.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    flip = true;
  } else {
    px = r.ctx.getImageData(0, 0, w, h).data;
  }
  // Portrait fit, identical to src/rendering/layout.js (margin 0.04).
  const margin = 0.04;
  const aspect = a.aspect;
  let fw = w * (1 - margin * 2);
  let fh = fw / aspect;
  if (fh > h * (1 - margin * 2)) {
    fh = h * (1 - margin * 2);
    fw = fh * aspect;
  }
  const ox = (w - fw) / 2;
  const oy = (h - fh) / 2;
  const bbox = a.blueprint.manifest.accessory.bbox_norm;
  const ax0 = Math.max(0, Math.floor(ox + bbox[0] * fw));
  const ax1 = Math.min(w, Math.ceil(ox + bbox[2] * fw));
  const ay0 = Math.max(0, Math.floor(oy + bbox[1] * fh));
  const ay1 = Math.min(h, Math.ceil(oy + bbox[3] * fh));
  let lit = 0;
  let sumAll = 0;
  let maxVal = 0;
  let accLit = 0;
  let accSum = 0;
  const litThreshold = 10;
  const idxAt = (x, y) => ((flip ? h - 1 - y : y) * w + x) * 4;
  for (let y = 0; y < h; y++) {
    const inY = y >= ay0 && y < ay1;
    for (let x = 0; x < w; x++) {
      const i = idxAt(x, y);
      const lum = (px[i] + px[i + 1] + px[i + 2]) / 3;
      sumAll += lum;
      if (lum > maxVal) maxVal = lum;
      if (lum > litThreshold) {
        lit++;
        if (inY && x >= ax0 && x < ax1) {
          accLit++;
          accSum += lum;
        }
      }
    }
  }
  const accPixels = Math.max(1, (ax1 - ax0) * (ay1 - ay0));
  let visible = 0;
  for (let i = 0; i < a.motion.count; i++) if (a.motion.data[i * 4 + 2] > 0) visible++;
  return {
    w,
    h,
    lit,
    meanAll: sumAll / (w * h),
    maxVal,
    accLit,
    accPixels,
    accMean: accSum / accPixels,
    visible,
    count: a.motion.count,
  };
}

// Mean living displacement (normalized to viewport height) for one region
// between two times, using explicit motion multipliers.
function pageMotionShift({ t0, t1, params, region }) {
  const a = window.__herApp;
  const M = a.motion;
  const P = a.particles;
  const A = P.aspect;
  M.computeAt(t0, params, null);
  const A0 = Float32Array.from(M.data);
  M.computeAt(t1, params, null);
  let sum = 0;
  let sumX = 0;
  let sumY = 0;
  let n = 0;
  let max = 0;
  for (let i = 0; i < P.count; i++) {
    if (P.region[i] !== region) continue;
    const o = i * 4;
    if (A0[o + 2] <= 0 || M.data[o + 2] <= 0) continue;
    const dx = (M.data[o] - A0[o]) * A;
    const dy = M.data[o + 1] - A0[o + 1];
    const d = Math.hypot(dx, dy);
    sum += d;
    sumX += dx;
    sumY += dy;
    if (d > max) max = d;
    n++;
  }
  return { mean: n ? sum / n : 0, net: n ? Math.hypot(sumX / n, sumY / n) : 0, max, n };
}

// Sum of intensities with and without an active pointer at (u, v), globally
// and within a local radius around the pointer.
function pagePointerBoost({ t, params, u, v }) {
  const a = window.__herApp;
  const M = a.motion;
  const P = a.particles;
  const A = P.aspect;
  const near = (i) => Math.hypot((P.u[i] - u) * A, P.v[i] - v) < 0.06;
  M.computeAt(t, params, null);
  let base = 0;
  let localBase = 0;
  let localN = 0;
  for (let i = 0; i < M.count; i++) {
    const inten = M.data[i * 4 + 2];
    base += inten;
    if (near(i)) {
      localBase += inten;
      localN++;
    }
  }
  M.computeAt(t, params, { u, v, active: true });
  let boosted = 0;
  let localBoost = 0;
  for (let i = 0; i < M.count; i++) {
    const inten = M.data[i * 4 + 2];
    boosted += inten;
    if (near(i)) localBoost += inten;
  }
  return { base, boosted, globalRatio: boosted / base, localRatio: localBoost / localBase, localN };
}

async function ensurePanel(page, open) {
  await page.evaluate((o) => window.__herApp.ui.setPanelOpen(o), open);
  await page.waitForTimeout(open ? 560 : 480);
}

function pageRippleBoost({ t, u, v }) {
  const a = window.__herApp;
  const M = a.motion;
  const params = { hair: 1, breathing: 1, movement: 1 };
  M.ripples.length = 0;
  M.computeAt(t, params, null);
  let base = 0;
  for (let i = 0; i < M.count; i++) base += M.data[i * 4 + 2];
  M.ripples = [{ u, v, t0: t }];
  M.computeAt(t + 0.3, params, null);
  let withRipple = 0;
  for (let i = 0; i < M.count; i++) withRipple += M.data[i * 4 + 2];
  M.computeAt(t + 0.3, params, null);
  M.ripples.length = 0;
  M.computeAt(t + 0.3, params, null);
  let after = 0;
  for (let i = 0; i < M.count; i++) after += M.data[i * 4 + 2];
  return { base: after, withRipple };
}

async function frameStats(page, t, overrides) {
  return page.evaluate(pageFrameStats, { t, overrides: overrides ?? null });
}
async function motionShift(page, t0, t1, params, region) {
  return page.evaluate(pageMotionShift, { t0, t1, params, region });
}
async function setRange(page, id, value) {
  await page.evaluate(
    ({ id, value }) => {
      const input = document.getElementById(id);
      input.value = String(value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    },
    { id, value },
  );
}
async function waitReady(page, timeout = 30000) {
  await page.waitForFunction(() => window.__herApp && window.__herApp.ready === true, null, { timeout });
  await page.waitForTimeout(200);
}
async function freezeAt(page, t) {
  await page.evaluate((time) => {
    const a = window.__herApp;
    a.playing = false;
    a.motion.clock = time;
    a.motion.ripples.length = 0;
    a.dirty = true;
    if (a.ui) a.ui.wake();
  }, t);
  await page.waitForTimeout(180);
}

function trackPage(page) {
  const errors = [];
  const consoleErrors = [];
  const requests = [];
  const responses = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") consoleErrors.push(m.text());
  });
  page.on("request", (r) => requests.push({ url: r.url(), type: r.resourceType() }));
  page.on("response", async (r) => {
    responses.push({ url: r.url(), status: r.status(), contentType: r.headers()["content-type"] || "" });
  });
  return { errors, consoleErrors, requests, responses };
}

function isPrivateOrImageRequest(req) {
  if (/^data:/i.test(req.url)) return false;
  const u = req.url.toLowerCase();
  return /\.(jpe?g|png|webp|gif|bmp|avif|tiff?|svg)(\?|$)/.test(u) || /her\.jpe?g/.test(u) || /assets\/source/.test(u);
}

function recordToFile(obj, file) {
  fs.writeFileSync(path.join(OUT_DIR, file), JSON.stringify(obj, null, 2));
}

// ---------------------------------------------------------------------------
// Scenario 1: desktop main page
// ---------------------------------------------------------------------------
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
const page = await context.newPage();
const net = trackPage(page);
await page.goto(BASE, { waitUntil: "load" });
await waitReady(page);

const bootInfo = await page.evaluate(() => {
  const a = window.__herApp;
  const cs = getComputedStyle(a.canvas);
  return {
    state: a.appEl.dataset.state,
    backend: a.renderer.name,
    bloom: a.renderer.bloom,
    gpu: a.renderer.gpu,
    count: a.particles.count,
    regionCounts: a.particles.regionCounts,
    accessoryCount: a.particles.accessoryCount,
    integrity: a.blueprint.integrity,
    dpr: a.perf.dpr,
    canvasW: a.canvas.width,
    canvasH: a.canvas.height,
    canvasCursor: cs.cursor,
    settings: { ...a.settings },
    bodyBg: getComputedStyle(document.body).backgroundColor,
  };
});

group("Boot & privacy");
await check("app boots ready on WebGL2 with the balanced 11,000-particle blueprint", () => {
  assert.equal(bootInfo.state, "live");
  assert.equal(bootInfo.backend, "webgl2");
  assert.equal(bootInfo.bloom, true);
  assert.ok(bootInfo.gpu && bootInfo.gpu.length > 0, "GPU string reported");
  assert.equal(bootInfo.count, 11000);
  assert.equal(bootInfo.regionCounts.reduce((s, n) => s + n, 0), 11000);
  assert.equal(bootInfo.accessoryCount, Math.round(11000 * 0.055));
  assert.equal(bootInfo.accessoryCount, bootInfo.regionCounts[4]);
  assert.equal(bootInfo.integrity, "verified");
  assert.equal(bootInfo.dpr, 1);
  assert.equal(bootInfo.canvasW, 1440);
  assert.equal(bootInfo.canvasH, 900);
  assert.equal(bootInfo.settings.densityProfile, "balanced");
  assert.equal(bootInfo.bodyBg, "rgb(0, 0, 0)");
  assert.equal(bootInfo.canvasCursor, "crosshair");
  return { backend: bootInfo.backend, gpu: bootInfo.gpu, accessory: bootInfo.accessoryCount };
});

await page.waitForTimeout(300);
await check("no console errors or uncaught page errors during boot", () => {
  assert.deepEqual(net.errors, []);
  assert.deepEqual(net.consoleErrors, []);
});

await check("network: only local app files; never the source photograph or any image", () => {
  assert.ok(net.requests.length >= 8, `expected app module requests, got ${net.requests.length}`);
  for (const req of net.requests) {
    assert.ok(req.url.startsWith(BASE), `request left localhost: ${req.url}`);
    assert.ok(!isPrivateOrImageRequest(req), `image/source request observed: ${req.url}`);
  }
  for (const res of net.responses) {
    assert.ok(res.status < 400, `failed request ${res.url} → ${res.status}`);
    assert.ok(!/^image\/(?!svg\+xml)/i.test(res.contentType), `image response: ${res.url} (${res.contentType})`);
  }
  const files = net.requests.map((r) => new URL(r.url).pathname);
  for (const f of files) {
    assert.ok(/^\/(src\/.*\.js|assets\/portrait\/(manifest\.json|fields\.bin)|style\.css|index\.html|favicon\.ico|)$/.test(f), `unexpected file fetched: ${f}`);
  }
  return `${net.requests.length} requests, all local numeric/code assets`;
});

await check("DOM: no <img>/<video>/<picture> elements and no CSS image URLs", async () => {
  const dom = await page.evaluate(() => {
    const forbidden = document.querySelectorAll("img, picture, video, source, object, embed, iframe").length;
    let bgUrls = 0;
    for (const el of document.querySelectorAll("*")) {
      const bg = getComputedStyle(el).backgroundImage;
      if (bg && bg !== "none" && /url\(/i.test(bg) && !/^url\("?data:image\/svg/i.test(bg)) bgUrls++;
    }
    return { forbidden, bgUrls, htmlHasJpeg: /HER\.jpe?g/i.test(document.documentElement.innerHTML) };
  });
  assert.equal(dom.forbidden, 0);
  assert.equal(dom.bgUrls, 0);
  assert.equal(dom.htmlHasJpeg, false);
});

await check("all required controls are present and wired", async () => {
  const ui = await page.evaluate(() => {
    const ids = ["btn-play", "btn-replay", "btn-settings", "btn-fullscreen", "btn-export", "btn-reset", "stage"];
    const settings = [...document.querySelectorAll("[data-setting]")].map((el) => el.dataset.setting);
    const densityOptions = [...document.querySelectorAll("#set-density option")].map((o) => o.value);
    return {
      missingIds: ids.filter((id) => !document.getElementById(id)),
      settings,
      densityOptions,
      playLabel: document.getElementById("btn-play").getAttribute("aria-label"),
      canvasLabel: document.getElementById("stage").getAttribute("aria-label"),
    };
  });
  assert.deepEqual(ui.missingIds, []);
  assert.deepEqual(ui.settings.sort(), ["breathing", "breathingMotion", "densityProfile", "glow", "hair", "hairMotion", "movement", "movementIntensity", "naturalMotion", "particleSize", "preset", "speed", "transition", "windInfluence"]);
  assert.deepEqual(ui.densityOptions, ["performance", "balanced", "high"]);
  assert.equal(ui.playLabel, "Pause");
  assert.match(ui.canvasLabel, /LED particle portrait/);
});

group("Opening sequence & picture quality");
const frameDark = await frameStats(page, 0.35);
await freezeAt(page, 0.35);
await page.screenshot({ path: path.join(SHOT_DIR, "01_darkness.png") });

const frameAwaken = await frameStats(page, 1.6);
await freezeAt(page, 1.6);
await page.screenshot({ path: path.join(SHOT_DIR, "02_awakening.png") });

const frameMid = await frameStats(page, 3.3);
await freezeAt(page, 3.3);
await page.screenshot({ path: path.join(SHOT_DIR, "03_formation.png") });

const frameFull = await frameStats(page, 8.2);
await freezeAt(page, 8.2);
await page.screenshot({ path: path.join(SHOT_DIR, "04_living_portrait.png") });

let frameGlowLow;
let frameGlowHigh;
let frameSizeLow;
let frameSizeHigh;

await check("A→D staged opening: darkness → awakening → formation → complete portrait", () => {
  assert.equal(frameDark.visible, 0, "no particles visible during complete darkness");
  assert.equal(frameDark.lit, 0, "canvas is pure black during darkness");
  assert.ok(frameAwaken.visible > 200, `awakening motes visible (${frameAwaken.visible})`);
  assert.ok(frameAwaken.lit > 300, `awakening lights pixels (${frameAwaken.lit})`);
  assert.ok(frameMid.visible > frameAwaken.visible, "more particles join during formation");
  assert.ok(frameMid.lit > frameAwaken.lit, "formation adds light");
  assert.ok(frameFull.lit > frameMid.lit, "completed portrait has more lit pixels than mid-formation");
  assert.equal(frameFull.visible, 11000, "all particles present at completion");
  return { darkLit: frameDark.lit, awakenLit: frameAwaken.lit, midLit: frameMid.lit, fullLit: frameFull.lit };
});

await check("portrait reads clearly: strong contrast on black with a bright, preserved jasmine garland", () => {
  // A recognisable LED portrait fills a meaningful portion of the canvas.
  assert.ok(frameFull.lit > 20000, `portrait lit pixels ${frameFull.lit}`);
  assert.ok(frameFull.maxVal > 150, `peak LED brightness ${frameFull.maxVal}`);
  assert.ok(frameFull.meanAll > 1.5, `overall canvas light ${frameFull.meanAll}`);
  // The garland occupies ~3.3% of the portrait area; it must carry dense light.
  const coverage = frameFull.accLit / frameFull.accPixels;
  assert.ok(coverage > 0.08, `garland lit coverage ${coverage.toFixed(3)}`);
  assert.ok(frameFull.accMean > 8, `garland mean luminance ${frameFull.accMean.toFixed(2)}`);
  // Restraint: the bright garland must not wash the whole accessory box to solid white.
  // Threshold adjusted for brighter portrait with bloom (was 0.75 for dimmer original).
  assert.ok(coverage < 0.85, `garland too saturated (${coverage.toFixed(3)})`);
  return {
    lit: frameFull.lit,
    max: Math.round(frameFull.maxVal),
    mean: Number(frameFull.meanAll.toFixed(2)),
    garlandCoverage: Number(coverage.toFixed(3)),
    garlandMean: Number(frameFull.accMean.toFixed(2)),
  };
});

group("Playback, replay & density");
await check("play/pause: clock advances while playing, freezes on button, resumes on Space", async () => {
  await page.evaluate(() => window.__herApp.setPlaying(true));
  await page.waitForTimeout(120);
  const c1 = await page.evaluate(() => window.__herApp.motion.clock);
  await page.waitForTimeout(450);
  const c2 = await page.evaluate(() => window.__herApp.motion.clock);
  assert.ok(c2 - c1 > 0.2, `clock should advance (Δ=${(c2 - c1).toFixed(3)}s)`);

  await page.click("#btn-play");
  const paused = await page.evaluate(() => ({
    playing: window.__herApp.playing,
    label: document.getElementById("btn-play").getAttribute("aria-label"),
    data: document.getElementById("app").dataset.playing,
    clock: window.__herApp.motion.clock,
  }));
  assert.equal(paused.playing, false);
  assert.equal(paused.label, "Play");
  assert.equal(paused.data, "false");
  await page.waitForTimeout(400);
  const stillPaused = await page.evaluate(() => window.__herApp.motion.clock);
  assert.ok(Math.abs(stillPaused - paused.clock) < 0.02, "clock must not advance while paused");

  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("Space");
  await page.waitForTimeout(120);
  const resumed = await page.evaluate(() => ({
    playing: window.__herApp.playing,
    label: document.getElementById("btn-play").getAttribute("aria-label"),
    clock: window.__herApp.motion.clock,
  }));
  assert.equal(resumed.playing, true);
  assert.equal(resumed.label, "Pause");
  await page.waitForTimeout(350);
  const later = await page.evaluate(() => window.__herApp.motion.clock);
  assert.ok(later > resumed.clock + 0.15, "clock advances again after Space");
  return { advanced: Number((c2 - c1).toFixed(2)) };
});

await check("replay: button and R key restart formation from darkness", async () => {
  await page.click("#btn-replay");
  await page.waitForTimeout(120);
  const c1 = await page.evaluate(() => window.__herApp.motion.clock);
  assert.ok(c1 < 0.6, `clock restarts near zero after replay click (${c1.toFixed(3)})`);
  const st = await frameStats(page, 0.3);
  assert.equal(st.lit, 0, "replayed sequence starts from darkness");

  await page.evaluate(() => {
    window.__herApp.motion.clock = 6;
    document.activeElement && document.activeElement.blur();
  });
  await page.keyboard.press("r");
  await page.waitForTimeout(100);
  const c2 = await page.evaluate(() => window.__herApp.motion.clock);
  assert.ok(c2 < 0.6, `R key restarts formation (${c2.toFixed(3)})`);
});

await check("particle density profiles rebuild 5,500 / 11,000 / 18,000 particles with reserved flowers", async () => {
  await ensurePanel(page, true);
  await page.selectOption("#set-density", "high");
  await page.waitForTimeout(120);
  const high = await page.evaluate(() => {
    const a = window.__herApp;
    return { count: a.particles.count, acc: a.particles.accessoryCount, counts: a.particles.regionCounts, perf: a.perf.particles, profile: a.settings.densityProfile, stored: JSON.parse(localStorage.getItem("her.settings.v2")).densityProfile };
  });
  assert.equal(high.count, 18000);
  assert.equal(high.acc, Math.round(18000 * 0.055));
  assert.equal(high.counts.reduce((s, n) => s + n, 0), 18000);
  assert.equal(high.perf, 18000);
  assert.equal(high.profile, "high");
  assert.equal(high.stored, "high");

  await page.selectOption("#set-density", "performance");
  await page.waitForTimeout(120);
  const perf = await page.evaluate(() => ({ count: window.__herApp.particles.count, acc: window.__herApp.particles.accessoryCount }));
  assert.equal(perf.count, 5500);
  assert.equal(perf.acc, Math.round(5500 * 0.055));

  await page.selectOption("#set-density", "balanced");
  await page.waitForTimeout(120);
  const bal = await page.evaluate(() => {
    const a = window.__herApp;
    let inside = true;
    for (let i = 0; i < a.particles.count; i++) if (!(a.particles.u[i] > 0 && a.particles.u[i] < 1 && a.particles.v[i] > 0 && a.particles.v[i] < 1)) inside = false;
    return { count: a.particles.count, inside };
  });
  assert.equal(bal.count, 11000);
  assert.equal(bal.inside, true);
  await ensurePanel(page, false);
  return { high: high.count, performance: perf.count, balanced: bal.count };
});

group("Living-motion & look sliders change the real animation");
await check("animation speed scales the clock (0.5× vs 2×)", async () => {
  const measure = async (speed) => {
    await setRange(page, "set-speed", speed);
    await page.waitForTimeout(100);
    const a = await page.evaluate(() => window.__herApp.motion.clock);
    await page.waitForTimeout(500);
    const b = await page.evaluate(() => window.__herApp.motion.clock);
    return b - a;
  };
  await page.evaluate(() => window.__herApp.setPlaying(true));
  const slow = await measure(0.5);
  const fast = await measure(2);
  const outText = await page.evaluate(() => document.getElementById("out-speed").textContent);
  assert.equal(outText, "2.00×");
  assert.ok(fast > slow * 2.5, `2× clock (${fast.toFixed(2)}) should advance far more than 0.5× (${slow.toFixed(2)}) in the same wall time`);
  await setRange(page, "set-speed", 1);
  return { slowDelta: Number(slow.toFixed(2)), fastDelta: Number(fast.toFixed(2)) };
});

await check("particle size changes rendered LED dot size", async () => {
  await setRange(page, "set-size", 0.6);
  await page.waitForTimeout(80);
  frameSizeLow = await frameStats(page, 8.2);
  await setRange(page, "set-size", 1.8);
  await page.waitForTimeout(80);
  frameSizeHigh = await frameStats(page, 8.2);
  const out = await page.evaluate(() => document.getElementById("out-size").textContent);
  assert.equal(out, "1.80×");
  // With additive blending, larger dots overlap more, so lit pixel count increases
  // sub-linearly. Expect at least 5% more lit pixels.
  assert.ok(frameSizeHigh.lit > frameSizeLow.lit * 1.05, `bigger dots light more pixels (${frameSizeLow.lit} → ${frameSizeHigh.lit})`);
  await setRange(page, "set-size", 1);
  await page.waitForTimeout(80);
  return { smallLit: frameSizeLow.lit, largeLit: frameSizeHigh.lit };
});

await check("glow intensity changes bloom/halo energy (0 → 2)", async () => {
  await setRange(page, "set-glow", 0);
  await page.waitForTimeout(80);
  frameGlowLow = await frameStats(page, 8.2);
  await setRange(page, "set-glow", 2);
  await page.waitForTimeout(80);
  frameGlowHigh = await frameStats(page, 8.2);
  const out = await page.evaluate(() => document.getElementById("out-glow").textContent);
  assert.equal(out, "2.00×");
  assert.ok(frameGlowHigh.meanAll > frameGlowLow.meanAll * 1.25, `glow adds light energy (${frameGlowLow.meanAll.toFixed(2)} → ${frameGlowHigh.meanAll.toFixed(2)})`);
  assert.ok(frameGlowHigh.maxVal >= frameGlowLow.maxVal);
  await setRange(page, "set-glow", 1);
  await page.waitForTimeout(80);
  return { meanGlow0: Number(frameGlowLow.meanAll.toFixed(2)), meanGlow2: Number(frameGlowHigh.meanAll.toFixed(2)) };
});

await check("hair breeze drives per-strand hair sway far above flowers and clothing", async () => {
  const params = (hair) => ({ hair, breathing: 0, movement: 0 });
  await setRange(page, "set-hair", 0);
  await page.waitForTimeout(60);
  const offHair = await motionShift(page, 10, 10.35, params(0), 1);
  const offFlower = await motionShift(page, 10, 10.35, params(0), 4);
  await setRange(page, "set-hair", 2);
  await page.waitForTimeout(60);
  const hair2 = await motionShift(page, 10, 10.35, params(2), 1);
  const flower2 = await motionShift(page, 10, 10.35, params(2), 4);
  const cloth2 = await motionShift(page, 10, 10.35, params(2), 3);
  const out = await page.evaluate(() => document.getElementById("out-hair").textContent);
  assert.equal(out, "2.00×");
  assert.ok(offHair.mean < 1e-4, "hair=0 stops hair sway completely");
  assert.ok(offFlower.mean < 1e-4, "hair=0 stops flower sway");
  assert.ok(hair2.mean > 1e-3, `hair sway is visible at hair=2 (${hair2.mean.toFixed(5)})`);
  assert.ok(hair2.mean > cloth2.mean * 3, `hair (${hair2.mean.toFixed(5)}) must move far more than clothing (${cloth2.mean.toFixed(5)})`);
  assert.ok(hair2.mean > flower2.mean * 2, `hair (${hair2.mean.toFixed(5)}) must move more than the attached garland (${flower2.mean.toFixed(5)})`);
  assert.ok(flower2.mean > 0, "garland sways gently with the hair");
  await setRange(page, "set-hair", 1);
  await page.waitForTimeout(60);
  const hair1 = await motionShift(page, 10, 10.35, params(1), 1);
  assert.ok(hair2.mean > hair1.mean * 1.6, "hair=2 nearly doubles hair=1 sway");
  return { hair2: Number(hair2.mean.toFixed(5)), hair1: Number(hair1.mean.toFixed(5)), flower2: Number(flower2.mean.toFixed(5)), cloth2: Number(cloth2.mean.toFixed(5)) };
});

await check("breathing intensity scales torso motion independently", async () => {
  await setRange(page, "set-breathing", 0);
  await page.waitForTimeout(60);
  const off = await motionShift(page, 10, 10.5, { hair: 0, breathing: 0, movement: 0 }, 3);
  await setRange(page, "set-breathing", 0.5);
  await page.waitForTimeout(60);
  const low = await motionShift(page, 10, 10.5, { hair: 0, breathing: 0.5, movement: 0 }, 3);
  await setRange(page, "set-breathing", 2);
  await page.waitForTimeout(60);
  const high = await motionShift(page, 10, 10.5, { hair: 0, breathing: 2, movement: 0 }, 3);
  const out = await page.evaluate(() => document.getElementById("out-breathing").textContent);
  assert.equal(out, "2.00×");
  assert.ok(off.mean === 0, "breathing=0 keeps the torso still");
  assert.ok(low.mean > 0, "breathing moves the torso");
  assert.ok(high.mean > low.mean * 3, `breathing=2 (${high.mean.toFixed(5)}) vs 0.5 (${low.mean.toFixed(5)})`);
  await setRange(page, "set-breathing", 1);
  await page.waitForTimeout(60);
  return { low: Number(low.mean.toFixed(5)), high: Number(high.mean.toFixed(5)) };
});

await check("head & body movement adds subtle 2.5D head motion", async () => {
  await setRange(page, "set-movement", 0);
  await page.waitForTimeout(60);
  const off = await motionShift(page, 10, 10.6, { hair: 0, breathing: 0, movement: 0 }, 1);
  await setRange(page, "set-movement", 0.5);
  await page.waitForTimeout(60);
  const low = await motionShift(page, 10, 10.6, { hair: 0, breathing: 0, movement: 0.5 }, 1);
  await setRange(page, "set-movement", 2);
  await page.waitForTimeout(60);
  const high = await motionShift(page, 10, 10.6, { hair: 0, breathing: 0, movement: 2 }, 1);
  const out = await page.evaluate(() => document.getElementById("out-movement").textContent);
  assert.equal(out, "2.00×");
  assert.ok(off.mean < 1e-5, "movement=0 keeps the head still");
  assert.ok(low.mean > 0, "head moves subtly at 0.5×");
  assert.ok(high.mean > low.mean * 3, `movement=2 (${high.mean.toFixed(5)}) vs 0.5 (${low.mean.toFixed(5)})`);
  assert.ok(high.mean < 0.03, "movement stays subtle, not a rigid whole-body swing");
  await setRange(page, "set-movement", 1);
  await page.waitForTimeout(60);
  return { low: Number(low.mean.toFixed(5)), high: Number(high.mean.toFixed(5)) };
});

await check("reset settings restores every default in state, DOM and storage", async () => {
  await ensurePanel(page, true);
  await setRange(page, "set-glow", 1.7);
  await setRange(page, "set-hair", 0.4);
  await page.selectOption("#set-density", "high");
  await page.waitForTimeout(100);
  await page.click("#btn-reset");
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => {
    const a = window.__herApp;
    return {
      settings: { ...a.settings },
      storage: localStorage.getItem("her.settings.v2"),
      glow: document.getElementById("set-glow").value,
      glowOut: document.getElementById("out-glow").textContent,
      hair: document.getElementById("set-hair").value,
      density: document.getElementById("set-density").value,
      count: a.particles.count,
      status: document.getElementById("sr-status").textContent,
    };
  });
  assert.deepEqual(
    { densityProfile: after.settings.densityProfile, glow: after.settings.glow, hair: after.settings.hair, particleSize: after.settings.particleSize, breathing: after.settings.breathing, movement: after.settings.movement, speed: after.settings.speed },
    { densityProfile: "balanced", glow: 1, hair: 1, particleSize: 1, breathing: 1, movement: 1, speed: 1 },
  );
  assert.equal(after.storage, null);
  assert.equal(after.glow, "1");
  assert.equal(after.glowOut, "1.00×");
  assert.equal(after.hair, "1");
  assert.equal(after.density, "balanced");
  assert.equal(after.count, 11000);
  assert.match(after.status, /reset/i);
  await ensurePanel(page, false);
});

group("Settings persistence, panel & chrome");
await check("settings persist across reload (localStorage only) and can be reset again", async () => {
  await page.click("#btn-settings");
  await page.waitForTimeout(300);
  await setRange(page, "set-glow", 1.4);
  await setRange(page, "set-hair", 0.6);
  await page.selectOption("#set-density", "high");
  await page.waitForTimeout(120);
  await page.reload({ waitUntil: "load" });
  await waitReady(page);
  const restored = await page.evaluate(() => {
    const a = window.__herApp;
    return {
      glow: a.settings.glow,
      hair: a.settings.hair,
      profile: a.settings.densityProfile,
      count: a.particles.count,
      glowDom: document.getElementById("set-glow").value,
      glowOut: document.getElementById("out-glow").textContent,
      densityDom: document.getElementById("set-density").value,
      sr: document.getElementById("sr-status").textContent,
    };
  });
  assert.equal(restored.glow, 1.4);
  assert.equal(restored.hair, 0.6);
  assert.equal(restored.profile, "high");
  assert.equal(restored.count, 18000);
  assert.equal(restored.glowDom, "1.4");
  assert.equal(restored.glowOut, "1.40×");
  assert.equal(restored.densityDom, "high");
  await page.click("#btn-settings");
  await page.waitForTimeout(300);
  await page.click("#btn-reset");
  await page.waitForTimeout(120);
  await page.click("#btn-close-panel");
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => localStorage.getItem("her.settings.v2")), null);
});

await check("settings panel: H opens, Escape closes, focus managed, inert/aria toggled", async () => {
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press("h");
  await page.waitForTimeout(600);
  const open = await page.evaluate(() => {
    const p = document.getElementById("panel");
    const btn = document.getElementById("btn-settings");
    const rect = p.getBoundingClientRect();
    return {
      open: p.classList.contains("open"),
      hidden: p.getAttribute("aria-hidden"),
      inert: p.inert,
      expanded: btn.getAttribute("aria-expanded"),
      onscreen: rect.right <= window.innerWidth + 1 && rect.left >= -1 && rect.width > 250,
      focusId: document.activeElement && document.activeElement.id,
      opacity: getComputedStyle(p).opacity,
    };
  });
  assert.equal(open.open, true);
  assert.equal(open.hidden, "false");
  assert.equal(open.inert, false);
  assert.equal(open.expanded, "true");
  assert.equal(open.onscreen, true);
  assert.equal(open.opacity, "1");
  assert.equal(open.focusId, "btn-close-panel");

  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const closed = await page.evaluate(() => {
    const p = document.getElementById("panel");
    return {
      open: p.classList.contains("open"),
      hidden: p.getAttribute("aria-hidden"),
      inert: p.inert,
      expanded: document.getElementById("btn-settings").getAttribute("aria-expanded"),
      focusId: document.activeElement && document.activeElement.id,
    };
  });
  assert.equal(closed.open, false);
  assert.equal(closed.hidden, "true");
  assert.equal(closed.inert, true);
  assert.equal(closed.expanded, "false");
  assert.equal(closed.focusId, "btn-settings");

  await page.click("#btn-settings");
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => document.getElementById("panel").classList.contains("open")), true);
  await page.click("#btn-close-panel");
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => document.getElementById("panel").classList.contains("open")), false);
});

await check("chrome auto-hides while living and returns on pointer movement", async () => {
  await page.evaluate(() => {
    window.__herApp.setPlaying(true);
    document.activeElement && document.activeElement.blur();
  });
  await page.mouse.move(720, 450);
  await page.waitForTimeout(400);
  const shown = await page.evaluate(() => !document.getElementById("app").classList.contains("chrome-idle") && getComputedStyle(document.querySelector(".hint")).opacity);
  assert.ok(parseFloat(shown) > 0.8, `chrome visible right after pointer move (${shown})`);
  await page.waitForTimeout(4300);
  const hidden = await page.evaluate(() => ({
    idle: document.getElementById("app").classList.contains("chrome-idle"),
    hintOpacity: getComputedStyle(document.querySelector(".hint")).opacity,
    transportOpacity: getComputedStyle(document.querySelector(".transport")).opacity,
  }));
  assert.equal(hidden.idle, true);
  assert.ok(parseFloat(hidden.hintOpacity) < 0.15, `hint fades out (${hidden.hintOpacity})`);
  assert.ok(parseFloat(hidden.transportOpacity) < 0.15, `transport fades out (${hidden.transportOpacity})`);
  await page.mouse.move(700, 440);
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => document.getElementById("app").classList.contains("chrome-idle")), false);
});

group("Pointer light & ripple");
await check("pointer over the portrait drives the soft light; click adds a ripple", async () => {
  await page.evaluate(() => window.__herApp.setPlaying(true));
  await page.mouse.move(725, 440);
  await page.waitForTimeout(150);
  const ptr = await page.evaluate(() => ({ ...window.__herApp.pointer }));
  assert.equal(ptr.active, true);
  assert.ok(Math.abs(ptr.u - 0.5) < 0.12 && Math.abs(ptr.v - 0.5) < 0.15, `pointer normalized over portrait centre (${ptr.u.toFixed(2)}, ${ptr.v.toFixed(2)})`);

  await page.mouse.click(725, 440);
  await page.waitForTimeout(80);
  const ripples = await page.evaluate(() => window.__herApp.motion.ripples.length);
  assert.ok(ripples >= 1 && ripples <= 3, `click adds a bounded ripple (${ripples})`);

  const boost = await page.evaluate(pagePointerBoost, { t: 11, params: { hair: 1, breathing: 1, movement: 1 }, u: 0.5, v: 0.5 });
  assert.ok(boost.localN > 10, `pointer light covers a local patch (${boost.localN} particles)`);
  assert.ok(boost.localRatio > 1.05 && boost.localRatio < 1.5, `pointer light softly boosts nearby LEDs (local ×${boost.localRatio.toFixed(3)})`);
  assert.ok(boost.globalRatio > 1.001 && boost.globalRatio < 1.2, `pointer light stays local, not a global flash (total ×${boost.globalRatio.toFixed(4)})`);
  const ripple = await page.evaluate(pageRippleBoost, { t: 11, u: 0.5, v: 0.5 });
  assert.ok(ripple.withRipple > ripple.base * 1.01, "ripple adds a travelling brightness wave");
  await page.mouse.move(60, 80);
  await page.waitForTimeout(80);
  assert.equal(await page.evaluate(() => window.__herApp.pointer.active), false);
  return { pointerLocalBoost: Number(boost.localRatio.toFixed(3)), pointerGlobalBoost: Number(boost.globalRatio.toFixed(4)), rippleBoost: Number((ripple.withRipple / ripple.base).toFixed(3)) };
});

group("Fullscreen");
await check("fullscreen button toggles requestFullscreen and reflects state", async () => {
  await page.click("#btn-settings");
  await page.waitForTimeout(350);
  const before = await page.evaluate(() => ({ active: Boolean(document.fullscreenElement), press: document.getElementById("btn-fullscreen").getAttribute("aria-pressed"), label: document.getElementById("fullscreen-label").textContent }));
  assert.equal(before.active, false);
  assert.equal(before.press, "false");
  assert.equal(before.label, "Fullscreen");
  await page.click("#btn-fullscreen");
  await page.waitForTimeout(500);
  const on = await page.evaluate(() => ({ active: Boolean(document.fullscreenElement), press: document.getElementById("btn-fullscreen").getAttribute("aria-pressed"), label: document.getElementById("fullscreen-label").textContent }));
  assert.equal(on.active, true, "document entered fullscreen");
  assert.equal(on.press, "true");
  assert.equal(on.label, "Exit fullscreen");
  await page.click("#btn-fullscreen");
  await page.waitForTimeout(500);
  const off = await page.evaluate(() => ({ active: Boolean(document.fullscreenElement), press: document.getElementById("btn-fullscreen").getAttribute("aria-pressed"), label: document.getElementById("fullscreen-label").textContent }));
  assert.equal(off.active, false);
  assert.equal(off.press, "false");
  assert.equal(off.label, "Fullscreen");
  return "entered and exited fullscreen";
});

group("Screenshots & export");
await check("settings panel screenshot captured in living state", async () => {
  await page.evaluate(() => {
    const a = window.__herApp;
    a.setPlaying(false);
    a.motion.clock = 8.4;
    a.motion.ripples.length = 0;
    a.dirty = true;
    if (a.ui) a.ui.wake();
  });
  await page.waitForTimeout(220);
  await page.screenshot({ path: path.join(SHOT_DIR, "05_settings_panel.png") });
  await page.click("#btn-close-panel");
  await page.waitForTimeout(400);
});

let exportFile = null;
let exportCheck = null;
await check("export clip: records the live canvas, downloads a playable video", async () => {
  await page.evaluate(() => window.__herApp.setPlaying(true));
  await page.click("#btn-settings");
  await page.waitForTimeout(350);
  const downloadPromise = page.waitForEvent("download", { timeout: 25000 });
  await page.click("#btn-export");
  await page.waitForTimeout(700);
  const during = await page.evaluate(() => ({
    recording: window.__herApp.recording,
    badgeHidden: document.getElementById("rec-badge").hidden,
    badgeText: document.getElementById("rec-text").textContent,
    label: document.getElementById("export-label").textContent,
    disabled: document.getElementById("btn-export").disabled,
    panelOpen: document.getElementById("panel").classList.contains("open"),
    clock: window.__herApp.motion.clock,
  }));
  assert.equal(during.recording, true, "recorder active");
  assert.equal(during.badgeHidden, false, "recording badge shown");
  assert.match(during.badgeText, /Recording/);
  assert.equal(during.label, "Recording…");
  assert.equal(during.disabled, true);
  assert.equal(during.panelOpen, false, "panel closes so the clip stays clean");
  assert.ok(during.clock < 2, `export restarts the sequence from the opening (clock ${during.clock.toFixed(2)})`);

  const download = await downloadPromise;
  const suggested = download.suggestedFilename();
  await page.waitForTimeout(300);
  exportFile = path.join(EXPORT_DIR, suggested);
  await download.saveAs(exportFile);
  const after = await page.evaluate(() => ({
    recording: window.__herApp.recording,
    badgeHidden: document.getElementById("rec-badge").hidden,
    label: document.getElementById("export-label").textContent,
    disabled: document.getElementById("btn-export").disabled,
    status: document.getElementById("export-status").textContent,
    sr: document.getElementById("sr-status").textContent,
  }));
  assert.match(suggested, /^her-living-led-portrait-\d{8}-\d{6}\.(mp4|webm)$/);
  assert.equal(after.recording, false);
  assert.equal(after.badgeHidden, true);
  assert.equal(after.label, "Export clip");
  assert.equal(after.disabled, false);
  assert.match(after.status, /^Saved her-living-led-portrait-.*\.(mp4|webm) \(\d+\.\d MB/);
  const bytes = fs.statSync(exportFile).size;
  assert.ok(bytes > 150_000, `exported file is a real video (${bytes} bytes)`);

  const probe = JSON.parse(
    execFileSync("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", exportFile], { encoding: "utf8" }),
  );
  const v = probe.streams.find((s) => s.codec_type === "video");
  const duration = Number(probe.format.duration);
  const codec = v.codec_name;
  exportCheck = {
    file: path.basename(exportFile),
    bytes,
    container: path.extname(exportFile).slice(1),
    codec,
    width: v.width,
    height: v.height,
    duration: Number(duration.toFixed(2)),
    fps: v.avg_frame_rate,
    status: after.status,
  };
  assert.ok(["h264", "vp9", "vp8"].includes(codec), `video codec ${codec}`);
  assert.equal(v.width, 1440);
  assert.equal(v.height, 900);
  assert.ok(duration > 8.8 && duration < 12.5, `clip duration ≈ ${duration.toFixed(2)}s`);
  assert.ok(bytes > 500_000, `video has substantial data (${bytes} bytes)`);
  return exportCheck;
});

await check("UI screenshot after export still clean (post-export state)", async () => {
  await page.evaluate(() => {
    const a = window.__herApp;
    a.setPlaying(false);
    a.motion.clock = 8.6;
    a.motion.ripples.length = 0;
    a.dirty = true;
    if (a.ui) a.ui.wake();
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOT_DIR, "06_after_export.png") });
});

await check("no runtime errors accumulated on the main page", () => {
  assert.deepEqual(net.errors, []);
  assert.deepEqual(net.consoleErrors, []);
  return `${net.requests.length} requests, 0 errors`;
});

group("Performance measurements (headless Chrome, living phase)");
const perfSamples = [];
async function measureLive(profile, ms = 4500) {
  await page.evaluate((profileName) => {
    const a = window.__herApp;
    a.updateSetting("densityProfile", profileName);
    a.setPlaying(true);
  }, profile);
  // Jump straight into the fully living phase to measure steady-state cost.
  await page.evaluate(() => {
    const a = window.__herApp;
    a.motion.clock = 9.5;
    a.motion.ripples.length = 0;
    a._fpsEma = 0;
    a._intervals.length = 0;
    a._workEma = 0;
    a._renderEma = 0;
    a.perf.frames = 0;
  });
  await page.waitForTimeout(ms);
  const sample = await page.evaluate(() => ({ ...window.__herPerf }));
  perfSamples.push({
    profile,
    particles: sample.particles,
    accessoryParticles: sample.accessoryParticles,
    avgFps: sample.avgFps,
    fps: sample.fps,
    frameMs: sample.frameMs,
    renderMs: sample.renderMs,
    frames: sample.frames,
    backend: sample.backend,
    bloom: sample.bloom,
    gpu: sample.gpu,
    width: sample.width,
    height: sample.height,
    dpr: sample.dpr,
  });
  return sample;
}

await check("measures living-phase frame rate for Performance / Balanced / High Density", async () => {
  for (const profile of ["performance", "balanced", "high"]) {
    const s = await measureLive(profile, 4000);
    assert.ok(s.frames > 30, `${profile}: expected sustained animation (${s.frames} frames)`);
    assert.ok(s.avgFps > 5, `${profile}: avgFps ${s.avgFps}`);
  }
  await page.evaluate(() => window.__herApp.updateSetting("densityProfile", "balanced"));
  return perfSamples.map((p) => `${p.profile}:${p.avgFps}fps/${p.frameMs}ms`);
});

const cpu =
  os.cpus()?.[0]?.model?.trim() ?? "unknown CPU";
const perfReport = {
  measuredAt: new Date().toISOString(),
  environment: {
    browser: `Chrome ${browserVersion} (headless, system install)`,
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    cpu,
    logicalCores: os.cpus()?.length ?? null,
    memoryGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    renderer: "ANGLE / D3D11 (software SwiftShader flags available; see gpu string)",
    viewport: "1440×900 @1x",
    note: "Headless automation numbers include SwiftShader/virtual-vsync effects; treat as relative guidance between profiles, not a GPU benchmark.",
  },
  samples: perfSamples,
};
recordToFile(perfReport, "perf-report.json");

// ---------------------------------------------------------------------------
// Scenario 2: Canvas 2D fallback (?renderer=canvas2d)
// ---------------------------------------------------------------------------
group("Canvas 2D fallback");
await check("?renderer=canvas2d boots, renders the portrait, and keeps the same motion", async () => {
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const p2 = await c2.newPage();
  const n2 = trackPage(p2);
  await p2.goto(BASE + "?renderer=canvas2d", { waitUntil: "load" });
  await waitReady(p2);
  const info = await p2.evaluate(() => ({ backend: window.__herApp.renderer.name, bloom: window.__herApp.renderer.bloom, count: window.__herApp.particles.count }));
  assert.equal(info.backend, "canvas2d");
  assert.equal(info.bloom, false);
  assert.equal(info.count, 11000);
  const dark = await frameStats(p2, 0.35);
  assert.equal(dark.lit, 0, "Canvas2D fallback also starts from pure black");
  const full = await frameStats(p2, 8.2);
  assert.ok(full.lit > 15000, `Canvas 2D fallback renders the portrait (${full.lit} lit px)`);
  assert.ok(full.accLit > 200, `Canvas 2D fallback keeps the garland lit (${full.accLit})`);
  await freezeAt(p2, 8.2);
  await p2.screenshot({ path: path.join(SHOT_DIR, "07_canvas2d_fallback.png") });
  await p2.click("#btn-replay");
  await p2.waitForTimeout(100);
  const clock = await p2.evaluate(() => window.__herApp.motion.clock);
  assert.ok(clock < 0.6, "replay works on Canvas2D fallback");
  assert.deepEqual(n2.errors, []);
  assert.deepEqual(n2.consoleErrors, []);
  await c2.close();
  return { lit: full.lit, garlandLit: full.accLit };
});

// ---------------------------------------------------------------------------
// Scenario 3: missing blueprint shows local setup instructions
// ---------------------------------------------------------------------------
group("Missing-blueprint state");
await check("missing blueprint shows setup instructions instead of failing silently", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.route("**/assets/portrait/manifest.json", (route) => route.fulfill({ status: 404, contentType: "text/plain", body: "Not Found" }));
  await p.goto(BASE, { waitUntil: "load" });
  await p.waitForSelector("#setup:not([hidden])", { timeout: 10000 });
  const state = await p.evaluate(() => ({
    state: document.getElementById("app").dataset.state,
    title: document.querySelector(".setup-title").textContent,
    text: document.getElementById("setup").textContent,
    detail: document.getElementById("setup-detail").textContent,
    hidden: document.getElementById("setup").hidden,
  }));
  assert.equal(state.state, "error");
  assert.equal(state.hidden, false);
  assert.match(state.title, /Portrait blueprint not built yet/);
  assert.match(state.text, /npm run build:blueprint/);
  assert.match(state.detail, /HTTP 404/);
  await p.screenshot({ path: path.join(SHOT_DIR, "08_missing_blueprint.png") });
  await ctx.close();
});

// ---------------------------------------------------------------------------
// Scenario 4: mobile portrait viewport (DPR 2)
// ---------------------------------------------------------------------------
group("Mobile viewport & reduced motion");
await check("mobile 390×844 @2x: boots, renders, bottom-sheet panel fits, no overflow", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  const n = trackPage(p);
  await p.goto(BASE, { waitUntil: "load" });
  await waitReady(p);
  const info = await p.evaluate(() => {
    const a = window.__herApp;
    return {
      backend: a.renderer.name,
      dpr: a.perf.dpr,
      canvasW: a.canvas.width,
      canvasH: a.canvas.height,
      count: a.particles.count,
      scrollW: document.documentElement.scrollWidth,
      innerW: window.innerWidth,
    };
  });
  assert.equal(info.backend, "webgl2");
  assert.equal(info.dpr, 2);
  assert.equal(info.canvasW, 780);
  assert.equal(info.canvasH, 1688);
  assert.equal(info.count, 11000);
  assert.ok(info.scrollW <= info.innerW, "no horizontal overflow");
  const full = await frameStats(p, 8.2);
  assert.ok(full.lit > 6000, `mobile portrait renders (${full.lit} lit px)`);
  const dark = await frameStats(p, 0.35);
  assert.equal(dark.lit, 0);
  await freezeAt(p, 8.2);
  await p.screenshot({ path: path.join(SHOT_DIR, "09_mobile_living.png") });

  await p.tap("#btn-settings");
  await p.waitForTimeout(700);
  const panel = await p.evaluate(() => {
    const rect = document.getElementById("panel").getBoundingClientRect();
    return {
      open: document.getElementById("panel").classList.contains("open"),
      left: rect.left,
      right: rect.right,
      bottom: rect.bottom,
      top: rect.top,
      innerW: window.innerWidth,
      innerH: window.innerHeight,
    };
  });
  assert.equal(panel.open, true);
  assert.ok(panel.left >= -1 && panel.right <= panel.innerW + 1, `panel fits horizontally (${panel.left}..${panel.right} of ${panel.innerW})`);
  assert.ok(panel.top > 60 && panel.bottom <= panel.innerH + 1, `panel is a bottom sheet (${panel.top}..${panel.bottom} of ${panel.innerH})`);
  await p.screenshot({ path: path.join(SHOT_DIR, "10_mobile_panel.png") });
  await p.tap("#btn-close-panel");
  await p.waitForTimeout(650);
  await p.evaluate(() => window.__herApp.setPlaying(true));
  await p.waitForTimeout(120);
  await p.tap("#btn-play");
  await p.waitForTimeout(120);
  assert.equal(await p.evaluate(() => window.__herApp.playing), false, "tap pause works on mobile");

  // Range sliders are touch-operable and sized comfortably.
  const hit = await p.evaluate(() => {
    const r = document.getElementById("set-glow").getBoundingClientRect();
    return { h: r.height, w: r.width };
  });
  assert.ok(hit.h >= 28 && hit.w > 200, `range slider touch target ${hit.w}×${hit.h}`);
  assert.deepEqual(n.errors, []);
  assert.deepEqual(n.consoleErrors, []);
  await ctx.close();
  return { lit: full.lit, panelHeight: Math.round(panel.bottom - panel.top) };
});

await check("prefers-reduced-motion: detected, damps living motion to 0.55× and disables UI transitions", async () => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const p = await ctx.newPage();
  const n = trackPage(p);
  await p.goto(BASE, { waitUntil: "load" });
  await waitReady(p);
  const rm = await p.evaluate(() => ({
    flag: window.__herApp.reducedMotion,
    scale: window.__herApp.motion.motionScale,
    recDotAnimation: getComputedStyle(document.querySelector(".rec-dot")).animationName,
    panelTransition: getComputedStyle(document.getElementById("panel")).transitionDuration,
  }));
  assert.equal(rm.flag, true);
  assert.equal(rm.scale, 0.55);
  assert.equal(rm.recDotAnimation, "none");
  // Hair sway amplitude must be damped on this page versus the default page.
  const shift = await motionShift(p, 10, 10.35, { hair: 2, breathing: 0, movement: 0 }, 1);
  assert.ok(shift.mean > 0 && shift.mean < 0.01, `damped hair sway still alive (${shift.mean.toFixed(5)})`);
  assert.deepEqual(n.errors, []);
  await ctx.close();
  return { motionScale: rm.scale, hairShift: Number(shift.mean.toFixed(5)) };
});

// ---------------------------------------------------------------------------
// Report & cleanup
// ---------------------------------------------------------------------------
await context.close();
await browser.close();
await new Promise((resolve) => server.close(resolve));

const failed = results.filter((r) => !r.ok);
const summary = {
  ranAt: new Date().toISOString(),
  chrome: browserVersion,
  chromePath,
  base: "ephemeral 127.0.0.1 static server (web/)",
  totals: { checks: results.length, passed: results.length - failed.length, failed: failed.length },
  exportProbe: exportCheck,
  performance: perfSamples,
  results,
};
recordToFile(summary, "e2e-report.json");

console.log(`\n══════════════════════════════════════════`);
console.log(`  e2e checks: ${results.length}  passed: ${results.length - failed.length}  failed: ${failed.length}`);
if (exportCheck) console.log(`  export: ${exportCheck.file} [${exportCheck.codec} ${exportCheck.width}×${exportCheck.height} ${exportCheck.duration}s ${(exportCheck.bytes / 1e6).toFixed(2)} MB]`);
for (const s of perfSamples) console.log(`  perf ${s.profile.padEnd(11)} ${String(s.particles).padStart(5)} particles  avgFps ${s.avgFps}  frame ${s.frameMs}ms  render ${s.renderMs}ms  frames ${s.frames}`);
console.log(`  artifacts: ${OUT_DIR}`);
console.log(`══════════════════════════════════════════`);
if (failed.length) {
  for (const f of failed) console.log(`\nFAILED [${f.group}] ${f.name}\n${f.error}`);
  process.exitCode = 1;
}
