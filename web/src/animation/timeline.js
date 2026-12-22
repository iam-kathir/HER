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

// Transition styles configuration
export const TRANSITION_STYLES = {
  gentle: {
    label: "Gentle",
    awakening: {
      duration: 1.3,
      clusterCount: 14,
      spawnRadius: 0.027,
      driftAmplitude: 1.0,
      driftSpeed: 1.0,
      intensityRamp: "smooth",
    },
    formation: {
      pathStrategy: "bezier",
      easing: "easeOutCubic",
      stagger: 1.0,
      overshoot: 0.0,
      settleDuration: 1.6,
    },
    visual: {
      brightnessCurve: "linear",
      sizeEvolution: 1.0,
      bloomRamp: "gentle",
      colorTemp: 0, // 0 = neutral, positive = warm, negative = cool
    },
    timing: {
      darknessEnd: 0.75,
      awakenStart: 0.75,
      awakenAppearEnd: 2.05,
      formStart: 1.4,
      formStartSpan: 3.55,
      formDurMin: 0.72,
      formDurMax: 1.08,
      livingRampStart: 5.9,
      livingFull: 7.6,
    },
  },
  cinematic: {
    label: "Cinematic",
    awakening: {
      duration: 2.0,
      clusterCount: 10,
      spawnRadius: 0.035,
      driftAmplitude: 0.7,
      driftSpeed: 0.6,
      intensityRamp: "slow",
    },
    formation: {
      pathStrategy: "bezierWave",
      easing: "easeOutQuart",
      stagger: 1.3,
      overshoot: 0.05,
      settleDuration: 2.0,
    },
    visual: {
      brightnessCurve: "slowRise",
      sizeEvolution: 1.0,
      bloomRamp: "gradual",
      colorTemp: 0.15, // subtle warm shift
    },
    timing: {
      darknessEnd: 1.0,
      awakenStart: 1.0,
      awakenAppearEnd: 3.0,
      formStart: 1.8,
      formStartSpan: 4.2,
      formDurMin: 0.9,
      formDurMax: 1.4,
      livingRampStart: 7.0,
      livingFull: 9.5,
    },
  },
  energetic: {
    label: "Energetic",
    awakening: {
      duration: 0.8,
      clusterCount: 18,
      spawnRadius: 0.02,
      driftAmplitude: 1.3,
      driftSpeed: 1.5,
      intensityRamp: "quick",
    },
    formation: {
      pathStrategy: "bezierSpring",
      easing: "easeOutBack",
      stagger: 0.7,
      overshoot: 0.12,
      settleDuration: 1.0,
    },
    visual: {
      brightnessCurve: "punchy",
      sizeEvolution: 1.1,
      bloomRamp: "sharp",
      colorTemp: 0.05,
    },
    timing: {
      darknessEnd: 0.5,
      awakenStart: 0.5,
      awakenAppearEnd: 1.3,
      formStart: 1.0,
      formStartSpan: 2.5,
      formDurMin: 0.5,
      formDurMax: 0.8,
      livingRampStart: 4.0,
      livingFull: 5.5,
    },
  },
  ethereal: {
    label: "Ethereal",
    awakening: {
      duration: 2.5,
      clusterCount: 12,
      spawnRadius: 0.04,
      driftAmplitude: 0.5,
      driftSpeed: 0.4,
      intensityRamp: "verySlow",
    },
    formation: {
      pathStrategy: "spiral",
      easing: "easeOutQuint",
      stagger: 1.5,
      overshoot: 0.0,
      settleDuration: 2.5,
    },
    visual: {
      brightnessCurve: "gentleRise",
      sizeEvolution: 0.95,
      bloomRamp: "minimal",
      colorTemp: -0.1, // subtle cool shift
    },
    timing: {
      darknessEnd: 1.2,
      awakenStart: 1.2,
      awakenAppearEnd: 3.7,
      formStart: 2.0,
      formStartSpan: 5.0,
      formDurMin: 1.0,
      formDurMax: 1.5,
      livingRampStart: 8.0,
      livingFull: 11.0,
    },
  },
  abrupt: {
    label: "Abrupt",
    awakening: {
      duration: 0.4,
      clusterCount: 8,
      spawnRadius: 0.015,
      driftAmplitude: 0.3,
      driftSpeed: 2.0,
      intensityRamp: "instant",
    },
    formation: {
      pathStrategy: "direct",
      easing: "easeOutExpo",
      stagger: 0.4,
      overshoot: 0.0,
      settleDuration: 0.6,
    },
    visual: {
      brightnessCurve: "immediate",
      sizeEvolution: 1.0,
      bloomRamp: "none",
      colorTemp: 0,
    },
    timing: {
      darknessEnd: 0.3,
      awakenStart: 0.3,
      awakenAppearEnd: 0.7,
      formStart: 0.6,
      formStartSpan: 1.4,
      formDurMin: 0.35,
      formDurMax: 0.5,
      livingRampStart: 2.5,
      livingFull: 3.5,
    },
  },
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
  transitionStyle: "gentle",
  naturalMotion: true,
  hairMotion: true,
  breathingMotion: true,
  movementIntensity: 1.0,
  windInfluence: 1.0,
};

export const SETTING_LIMITS = {
  particleSize: [0.5, 2.0],
  glow: [0.0, 2.0],
  hair: [0.0, 2.0],
  breathing: [0.0, 2.0],
  movement: [0.0, 2.0],
  speed: [0.25, 3.0],
  movementIntensity: [0.0, 2.0],
  windInfluence: [0.0, 2.0],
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
