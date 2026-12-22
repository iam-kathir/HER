// Shared portrait-fit maths so renderers and pointer mapping agree exactly.
export const PORTRAIT_MARGIN = 0.04;

export function portraitFit(width, height, aspect, margin = PORTRAIT_MARGIN) {
  const availW = width * (1 - margin * 2);
  const availH = height * (1 - margin * 2);
  let fitW = availW;
  let fitH = fitW / aspect;
  if (fitH > availH) {
    fitH = availH;
    fitW = fitH * aspect;
  }
  return { fitW, fitH, ox: (width - fitW) / 2, oy: (height - fitH) / 2 };
}

// Same LED diameter in both renderers. Spacing scales with particle count, so
// high density uses slightly smaller dots rather than merging into white blobs.
export function ledPointPx(fitHeight, count, size = 1) {
  const density = count > 0 ? Math.sqrt(11000 / count) : 1;
  return Math.max(1.2, fitHeight * 0.0054 * size * Math.min(1.16, Math.max(0.8, density)));
}

export function clientToPortrait(clientX, clientY, cssW, cssH, aspect, margin = PORTRAIT_MARGIN) {
  const fit = portraitFit(cssW, cssH, aspect, margin);
  return {
    u: (clientX - fit.ox) / fit.fitW,
    v: (clientY - fit.oy) / fit.fitH,
  };
}
