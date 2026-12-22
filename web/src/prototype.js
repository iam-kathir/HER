// Minimum viable LED particle prototype entry (visual validation only).
// Reuses the real runtime modules; the full app replaces this entry.
import { loadBlueprint } from "./core/blueprint.js";
import { processPortrait } from "./core/image-processor.js";
import { generateParticles } from "./particles/particle-system.js";
import { PortraitMotion } from "./animation/motion.js";
import { WebGLRenderer } from "./rendering/webgl-renderer.js";
import { Canvas2DRenderer } from "./rendering/canvas2d-renderer.js";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("stage");
const note = document.getElementById("note");

const rendererName = params.get("renderer") || "webgl2";
const count = Number(params.get("count")) || 11000;
const freezeT = params.has("t") ? Number(params.get("t")) : null;
const startT = params.has("start") ? Number(params.get("start")) : freezeT ?? 0;
const settings = {
  particleSize: Number(params.get("size")) || 1,
  glow: Number(params.get("glow")) || 1,
  hair: params.has("hair") ? Number(params.get("hair")) : 1,
  breathing: params.has("breathing") ? Number(params.get("breathing")) : 1,
  movement: params.has("movement") ? Number(params.get("movement")) : 1,
};

async function boot() {
  const blueprint = await loadBlueprint();
  const portrait = processPortrait(blueprint);
  const particles = generateParticles(portrait, blueprint.manifest, { count });
  const motion = new PortraitMotion(particles, blueprint.manifest, {
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
  const renderer = rendererName === "canvas2d" ? new Canvas2DRenderer(canvas) : new WebGLRenderer(canvas);

  let clock = startT;
  let raf = 0;
  let last = 0;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const aspect = blueprint.manifest.source.aspect;

  function resize() {
    renderer.resize(window.innerWidth, window.innerHeight, dpr, aspect);
  }
  resize();
  window.addEventListener("resize", resize);

  function draw() {
    motion.computeAt(clock, settings, null);
    renderer.render(motion.data, particles.count, settings);
  }

  function loop(ts) {
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0;
    last = ts;
    if (freezeT === null) {
      clock += dt;
      draw();
    }
    raf = requestAnimationFrame(loop);
  }

  draw();
  if (freezeT === null) raf = requestAnimationFrame(loop);

  window.__proto = {
    blueprint,
    portrait,
    particles,
    motion,
    renderer,
    settings,
    summary: {
      renderer: renderer.name,
      bloom: renderer.bloom,
      count: particles.count,
      regionCounts: particles.regionCounts,
      accessoryCount: particles.accessoryCount,
      toneStats: portrait.stats,
      gpu: renderer.gpu ?? null,
    },
    setTime(t) {
      clock = t;
      draw();
    },
    getTime: () => clock,
    stop() { cancelAnimationFrame(raf); },
    draw,
  };
  note.remove();
}

boot().catch((err) => {
  console.error(err);
  note.textContent = String(err.message || err);
  window.__protoError = String(err.stack || err);
});
