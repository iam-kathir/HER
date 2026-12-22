import test from "node:test";
import assert from "node:assert/strict";
import { PORTRAIT_MARGIN, portraitFit, clientToPortrait } from "../../src/rendering/layout.js";

test("portraitFit fits and centres the portrait for any viewport", () => {
  for (const [w, h, aspect] of [[1440, 900, 0.956], [900, 1440, 0.956], [1920, 1080, 0.5], [800, 800, 1.6]]) {
    const fit = portraitFit(w, h, aspect);
    assert.ok(Math.abs(fit.fitW / fit.fitH - aspect) < 1e-9);
    assert.ok(fit.fitW <= w * (1 - PORTRAIT_MARGIN * 2) + 1e-9);
    assert.ok(fit.fitH <= h * (1 - PORTRAIT_MARGIN * 2) + 1e-9);
    assert.ok(fit.fitW >= w * (1 - PORTRAIT_MARGIN * 2) - 1e-9 || fit.fitH >= h * (1 - PORTRAIT_MARGIN * 2) - 1e-9);
    assert.ok(Math.abs(fit.ox - (w - fit.fitW) / 2) < 1e-9);
    assert.ok(Math.abs(fit.oy - (h - fit.fitH) / 2) < 1e-9);
  }
});

test("clientToPortrait is the inverse of the fit and viewport centre maps to (0.5, 0.5)", () => {
  const w = 1440, h = 900, aspect = 0.956;
  const fit = portraitFit(w, h, aspect);
  const centre = clientToPortrait(w / 2, h / 2, w, h, aspect);
  assert.ok(Math.abs(centre.u - 0.5) < 1e-9);
  assert.ok(Math.abs(centre.v - 0.5) < 1e-9);
  const p = clientToPortrait(fit.ox + fit.fitW * 0.3, fit.oy + fit.fitH * 0.7, w, h, aspect);
  assert.ok(Math.abs(p.u - 0.3) < 1e-9);
  assert.ok(Math.abs(p.v - 0.7) < 1e-9);
});
