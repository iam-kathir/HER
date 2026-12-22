// Opening sequence timings (seconds on the animation clock).
// A darkness → B awakening → C centre-outward formation → D complete + living.
export const TIMELINE = {
  darknessEnd: 0.75,
  awakenStart: 0.75,
  awakenAppearEnd: 2.05,
  formStart: 1.4,
  formStartSpan: 3.55, // latest formation start = 4.95
  formDurMin: 0.72,
  formDurMax: 1.08, // latest arrival ≈ 6.03
  livingRampStart: 5.9,
  livingFull: 7.6,
  completeAt: 6.05,
  livingRampSeconds: 1.6,
};

export const DENSITY_PROFILES = {
  performance: { label: "Performance", count: 5500 },
  balanced: { label: "Balanced", count: 11000 },
  high: { label: "High Detail", count: 18000 },
};

export const DEFAULT_SETTINGS = {
  playing: true,
  densityProfile: "balanced",
  particleSize: 1.0,
  glow: 1.0,
  hair: 1.0,
  breathing: 1.0,
  movement: 1.0,
  speed: 1.0,
};

export const SETTING_LIMITS = {
  particleSize: [0.5, 2.0],
  glow: [0.0, 2.0],
  hair: [0.0, 2.0],
  breathing: [0.0, 2.0],
  movement: [0.0, 2.0],
  speed: [0.25, 3.0],
};

export const PRESETS = {
  gallery: {
    label: "Gallery Quiet",
    settings: {
      densityProfile: "balanced",
      particleSize: 1.0,
      glow: 0.6,
      hair: 0.4,
      breathing: 0.5,
      movement: 0.3,
      speed: 0.8,
    },
  },
  full: {
    label: "Full Bloom",
    settings: {
      densityProfile: "high",
      particleSize: 1.25,
      glow: 1.6,
      hair: 1.3,
      breathing: 1.2,
      movement: 1.1,
      speed: 1.1,
    },
  },
  calm: {
    label: "Calm Focus",
    settings: {
      densityProfile: "performance",
      particleSize: 0.85,
      glow: 0.4,
      hair: 0.2,
      breathing: 0.3,
      movement: 0.2,
      speed: 0.7,
    },
  },
};
