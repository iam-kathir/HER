// WebGL2 additive LED point-sprite renderer with a low-resolution bloom pass.
// Consumes the interleaved motion buffer: [u, v, intensity, sizeMul] per particle.
import { portraitFit, ledPointPx } from "./layout.js";

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;   // normalized portrait coords (u, v down)
layout(location = 1) in vec2 aData;  // x = intensity, y = size multiplier
uniform vec2 uFitN;     // portrait fit as fraction of target width/height
uniform vec2 uOriginN;  // fit top-left as fraction of target
uniform float uPointPx; // base sprite quad size in target pixels
uniform float uExposure;
out float vI;
void main() {
  float x = uOriginN.x + aPos.x * uFitN.x;
  float yTop = uOriginN.y + aPos.y * uFitN.y;
  gl_Position = vec4(x * 2.0 - 1.0, 1.0 - yTop * 2.0, 0.0, 1.0);
  float inten = aData.x * uExposure;
  vI = inten;
  float size = uPointPx * aData.y * (0.86 + 0.24 * min(inten, 1.2));
  gl_PointSize = max(1.0, size);
}`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in float vI;
uniform float uGlow;
uniform float uMode;   // 0 = main LED sprite, 1 = bloom source
uniform vec3 uColor;
out vec4 outColor;
void main() {
  vec2 d = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(d, d);
  if (r2 > 1.0) discard;
  float r = sqrt(r2);
  // Round LED die: larger solid core (0.8) with softer falloff for visible discs
  float disc = 1.0 - smoothstep(0.80, 0.95, r);
  float die = disc * (0.9 + 0.2 * exp(-r2 * 2.5));
  // Softer skirt for glow
  float skirt = exp(-r2 * 2.8) * (1.0 - smoothstep(0.85, 1.0, r)) * 0.12;
  float i = max(vI, 0.0);
  float glow = max(uGlow, 0.0);
  float a;
  if (uMode > 0.5) {
    a = (disc * 0.9 + skirt * 2.2) * i * glow;
  } else {
    a = die * i + skirt * i * glow;
  }
  outColor = vec4(uColor * a, a);
}`;

const QUAD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uDir;
out vec4 outColor;
void main() {
  vec4 c = texture(uTex, vUv) * 0.2270270270;
  c += (texture(uTex, vUv + uDir * 1.3846153846) + texture(uTex, vUv - uDir * 1.3846153846)) * 0.3162162162;
  c += (texture(uTex, vUv + uDir * 3.2307692308) + texture(uTex, vUv - uDir * 3.2307692308)) * 0.0702702703;
  outColor = c;
}`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uStrength;
out vec4 outColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  outColor = vec4(c * uStrength, 1.0);
}`;

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed: ${log}`);
  }
  return shader;
}

function link(gl, vsSource, fsSource) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSource);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link failed: ${log}`);
  }
  return prog;
}

function createTarget(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fbo, w, h };
}

function destroyTarget(gl, t) {
  if (!t) return;
  gl.deleteFramebuffer(t.fbo);
  gl.deleteTexture(t.tex);
}

export class WebGLRenderer {
  static isSupported() {
    try {
      const c = document.createElement("canvas");
      return Boolean(c.getContext("webgl2"));
    } catch {
      return false;
    }
  }

  constructor(canvas) {
    this.name = "webgl2";
    this.bloom = true;
    this.canvas = canvas;
    const gl = canvas.getContext("webgl2", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) throw new Error("WebGL2 is not available in this browser.");
    this.gl = gl;
    this.cssW = 1;
    this.cssH = 1;
    this.dpr = 1;
    this.aspect = 1;
    this.bloomW = 0;
    this.bloomH = 0;
    this.targetA = null;
    this.targetB = null;

    this.spriteProg = link(gl, PARTICLE_VS, PARTICLE_FS);
    this.blurProg = link(gl, QUAD_VS, BLUR_FS);
    this.compositeProg = link(gl, QUAD_VS, COMPOSITE_FS);

    this.spriteU = {
      fitN: gl.getUniformLocation(this.spriteProg, "uFitN"),
      originN: gl.getUniformLocation(this.spriteProg, "uOriginN"),
      pointPx: gl.getUniformLocation(this.spriteProg, "uPointPx"),
      exposure: gl.getUniformLocation(this.spriteProg, "uExposure"),
      glow: gl.getUniformLocation(this.spriteProg, "uGlow"),
      mode: gl.getUniformLocation(this.spriteProg, "uMode"),
      color: gl.getUniformLocation(this.spriteProg, "uColor"),
    };
    this.blurU = {
      tex: gl.getUniformLocation(this.blurProg, "uTex"),
      dir: gl.getUniformLocation(this.blurProg, "uDir"),
    };
    this.compositeU = {
      tex: gl.getUniformLocation(this.compositeProg, "uTex"),
      strength: gl.getUniformLocation(this.compositeProg, "uStrength"),
    };

    this.vao = gl.createVertexArray();
    this.quadVao = gl.createVertexArray();
    this.vbo = gl.createBuffer();
    this.capacity = 0;
    this.count = 0;

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 1);

    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    this.gpu = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    this.maxPointSize = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE)?.[1] ?? 64;
  }

  ensureParticleCapacity(count) {
    if (count <= this.capacity) return;
    const gl = this.gl;
    this.capacity = Math.max(count, Math.ceil(count * 1.25));
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.capacity * 4 * 4, gl.DYNAMIC_DRAW);
    gl.bindVertexArray(null);
  }

  resize(cssW, cssH, dpr, aspect = this.aspect) {
    const gl = this.gl;
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.aspect = aspect;
    const w = Math.max(1, Math.round(cssW * dpr));
    const h = Math.max(1, Math.round(cssH * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    const bw = Math.max(1, Math.floor(w / 4));
    const bh = Math.max(1, Math.floor(h / 4));
    if (!this.targetA || this.bloomW !== bw || this.bloomH !== bh) {
      destroyTarget(gl, this.targetA);
      destroyTarget(gl, this.targetB);
      this.targetA = createTarget(gl, bw, bh);
      this.targetB = createTarget(gl, bw, bh);
      this.bloomW = bw;
      this.bloomH = bh;
    }
  }

  _drawSprites(data, count, targetW, targetH, pointPx, exposure, glow, mode) {
    const gl = this.gl;
    // Fit the portrait inside the viewport with a small safe margin.
    const fit = portraitFit(targetW, targetH, this.aspect);
    const fitW = fit.fitW;
    const fitH = fit.fitH;
    const originX = fit.ox;
    const originY = fit.oy;
    const u = this.spriteU;
    gl.useProgram(this.spriteProg);
    gl.uniform2f(u.fitN, fitW / targetW, fitH / targetH);
    gl.uniform2f(u.originN, originX / targetW, originY / targetH);
    gl.uniform1f(u.pointPx, pointPx);
    gl.uniform1f(u.exposure, exposure);
    gl.uniform1f(u.glow, glow);
    gl.uniform1f(u.mode, mode);
    gl.uniform3f(u.color, 0.94, 0.97, 1.0);
    gl.bindVertexArray(this.vao);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.drawArrays(gl.POINTS, 0, count);
  }

  _quad(prog) {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindVertexArray(this.quadVao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  render(data, count, opts = {}) {
    const gl = this.gl;
    if (count <= 0) return;
    const glow = opts.glow ?? 1;
    const size = opts.particleSize ?? 1;
    const exposure = opts.exposure ?? 1;
    const bloom = Math.max(0, opts.bloom ?? 1);
    this.ensureParticleCapacity(count);
    this.count = count;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * 4);

    const W = this.canvas.width;
    const H = this.canvas.height;
    // Base LED sprite: density-aware, ~0.47% of the fitted portrait height.
    const fitH = portraitFit(W, H, this.aspect).fitH;
    const pointPx = ledPointPx(fitH, count, size);
    const glowAmt = Math.max(0, glow);

    // ---- Pass 1: main additive LED sprites straight to the canvas ----------
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    this._drawSprites(data, count, W, H, pointPx, exposure, glowAmt, 0);

    // ---- Pass 2: bloom source at quarter resolution -------------------------
    if (glowAmt > 0.001) {
      const { targetA: A, targetB: B } = this;
      const bw = A.w;
      const bh = A.h;
      gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo);
      gl.viewport(0, 0, bw, bh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const bloomPointPx = Math.max(1.2, ledPointPx(fitH, count, size) * (bh / H) * 1.45);
      this._drawSprites(data, count, bw, bh, bloomPointPx, exposure * 1.0, glowAmt, 1);

      // Separable Gaussian blur: A → B (horizontal), B → A (vertical).
      gl.disable(gl.BLEND);
      gl.bindFramebuffer(gl.FRAMEBUFFER, B.fbo);
      gl.viewport(0, 0, bw, bh);
      gl.useProgram(this.blurProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, A.tex);
      gl.uniform1i(this.blurU.tex, 0);
      gl.uniform2f(this.blurU.dir, 1 / bw, 0);
      this._quad(this.blurProg);

      gl.bindFramebuffer(gl.FRAMEBUFFER, A.fbo);
      gl.bindTexture(gl.TEXTURE_2D, B.tex);
      gl.uniform2f(this.blurU.dir, 0, 1 / bh);
      this._quad(this.blurProg);

      // Additive composite of the blurred glow over the main canvas.
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.compositeProg);
      gl.bindTexture(gl.TEXTURE_2D, A.tex);
      gl.uniform1i(this.compositeU.tex, 0);
      gl.uniform1f(this.compositeU.strength, 0.28 * glowAmt * bloom);
      gl.bindVertexArray(this.quadVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.BLEND);
  }

  dispose() {
    const gl = this.gl;
    destroyTarget(gl, this.targetA);
    destroyTarget(gl, this.targetB);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteVertexArray(this.quadVao);
    gl.deleteProgram(this.spriteProg);
    gl.deleteProgram(this.blurProg);
    gl.deleteProgram(this.compositeProg);
  }
}
