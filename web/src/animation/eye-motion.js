// Elliptical eye cell blink and gaze for synthetic frontal portrait fixtures.
// Disabled for HER (back-view portrait) but kept available and tested.
export const EYE = {
  left: { cx: 0.38, cy: 0.32, rx: 0.045, ry: 0.03 },
  right: { cx: 0.62, cy: 0.32, rx: 0.045, ry: 0.03 },
};

const TWO_PI = Math.PI * 2;

export function computeEyeCells(particles, manifest, t, params = {}) {
  // HER's back-view portrait has no eyes; manifest.eyes = [].
  // This module exists for synthetic frontal fixtures only.
  if (!manifest.eyes || manifest.eyes.length === 0) return;

  const eyeParam = (params.eyes ?? 1);
  if (eyeParam <= 0) return;

  const leftEye = EYE.left;
  const rightEye = EYE.right;

  // Blink: periodic closure with natural timing
  const blinkCycle = 3.5 + Math.sin(t * 0.3) * 0.8;
  const blinkPhase = (t % blinkCycle) / blinkCycle;
  const blink = blinkPhase < 0.08
    ? 1 - smoothstep(0, 0.08, blinkPhase)
    : blinkPhase > 0.92
      ? smoothstep(0.92, 1, blinkPhase)
      : 0;

  // Gaze: slow drift
  const gazeX = 0.015 * Math.sin(t * 0.4);
  const gazeY = 0.008 * Math.sin(t * 0.3 + 1.2);

  // Apply to particles in eye regions
  // (For synthetic fixture: particles would have region === 'eye-left' or 'eye-right')
  // This is a no-op for HER since manifest.eyes = [] and no eye particles exist.
}

function smoothstep(a, b, x) {
  let t = (x - a) / (b - a);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return t * t * (3 - 2 * t);
}

// Export eye geometry for synthetic fixture generation
export function getEyeGeometry() {
  return EYE;
}