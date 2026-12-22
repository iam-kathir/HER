// Temporary visual-check shooter (not part of the app). Usage: node _shoot.mjs <outdir> [tag]
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";
import { createStaticServer } from "../../server.js";

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const WEB_ROOT = path.resolve(HERE, "../..");
const outDir = path.resolve(process.argv[2] || path.join(WEB_ROOT, "../output/v2/iter"));
const tag = process.argv[3] || "iter";
fs.mkdirSync(outDir, { recursive: true });

const chromePath = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find((p) => p && fs.existsSync(p));
const server = createStaticServer(WEB_ROOT);
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}/`;
const browser = await chromium.launch({
  executablePath: chromePath,
  headless: true,
  args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
await page.goto(base, { waitUntil: "load" });
await page.waitForFunction(() => window.__herApp?.ready === true, null, { timeout: 30000 });

async function freeze(t, settings = {}, hideChrome = false) {
  await page.evaluate(({ t, settings, hideChrome }) => {
    const a = window.__herApp;
    a.playing = false;
    a.motion.clock = t;
    a.motion.ripples.length = 0;
    a.pointer.active = false;
    for (const [k, v] of Object.entries(settings)) a.settings[k] = v;
    const params = { hair: a.settings.hair, breathing: a.settings.breathing, movement: a.settings.movement };
    a.motion.computeAt(t, params, null);
    a.renderer.render(a.motion.data, a.motion.count, {
      particleSize: a.settings.particleSize,
      glow: a.settings.glow,
      exposure: 1,
    });
    let st = document.getElementById("shoot-hide");
    if (!st) {
      st = document.createElement("style");
      st.id = "shoot-hide";
      document.head.appendChild(st);
    }
    st.textContent = hideChrome ? ".chrome,.edge-fade{display:none!important}" : "";
  }, { t, settings, hideChrome });
}

const density = { performance: "performance", balanced: "balanced", high: "high" };
for (const [name, profile] of Object.entries(density)) {
  await page.evaluate((profile) => window.__herApp.updateSetting("densityProfile", profile), profile);
  await freeze(10, { particleSize: 1, glow: 1 }, true);
  await page.screenshot({ path: path.join(outDir, `${tag}_${name}.png`) });
}
await page.evaluate(() => window.__herApp.updateSetting("densityProfile", "balanced"));
for (const [name, t] of [["awakening", 1.65], ["formation", 3.6], ["settled", 10]]) {
  await freeze(t, { particleSize: 1, glow: 1 }, true);
  await page.screenshot({ path: path.join(outDir, `${tag}_${name}.png`) });
}
// Motion pair a fraction of a second apart, to check hair/bloom stability.
await freeze(10, { particleSize: 1, glow: 1 }, true);
await page.screenshot({ path: path.join(outDir, `${tag}_motionA.png`) });
await freeze(10.7, { particleSize: 1, glow: 1 }, true);
await page.screenshot({ path: path.join(outDir, `${tag}_motionB.png`) });
// Full UI shot at rest.
await freeze(10, { particleSize: 1, glow: 1 }, false);
await page.evaluate(() => { document.getElementById("shoot-hide").textContent = ""; });
const stats = await page.evaluate(() => {
  const a = window.__herApp;
  const p = a.particles;
  let sum = 0, min = 1, max = 0, hi = 0;
  for (let i = 0; i < p.count; i++) {
    const b = p.brightness[i];
    sum += b; if (b < min) min = b; if (b > max) max = b; if (b > 0.6) hi++;
  }
  const reg = [];
  for (let r = 0; r < 6; r++) reg.push(p.regionCounts[r]);
  return { count: p.count, meanB: sum / p.count, min, max, brightFrac: hi / p.count, regions: reg };
});
console.log(JSON.stringify({ base, stats }, null, 2));
await browser.close();
server.close();
