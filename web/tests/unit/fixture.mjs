// Synthetic blueprint fixture for unit tests (no private photograph involved).
import { processPortrait } from "../../src/core/image-processor.js";

export function makeFixture({ width = 96, height = 128, seed = 20261221 } = {}) {
  const n = width * height;
  const c = () => new Uint8Array(n);
  const luminance = c();
  const mask = c();
  const hair = c();
  const accessory = c();
  const region = c();

  const inAccessory = (x, y) => x >= Math.round(width * 0.55) && x < Math.round(width * 0.72) && y >= Math.round(height * 0.16) && y < Math.round(height * 0.34);
  const inHair = (x, y) => y < height * 0.5;
  const inSkin = (x, y) => !inHair(x, y) && y < height * 0.58 && x > width * 0.4 && x < width * 0.62;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const nx = (x + 0.5) / width;
      const ny = (y + 0.5) / height;
      const inBody = nx > 0.22 && nx < 0.78 && ny > 0.1 && ny < 0.96;
      if (!inBody) continue;
      mask[i] = 235;
      if (inAccessory(x, y)) {
        region[i] = 4;
        accessory[i] = 240;
        hair[i] = 0;
        luminance[i] = 235;
      } else if (inHair(x, y)) {
        region[i] = 1;
        hair[i] = 220;
        luminance[i] = Math.round(55 + 30 * ny + 12 * Math.sin(nx * 21));
      } else if (inSkin(x, y)) {
        region[i] = 2;
        luminance[i] = Math.round(150 + 30 * nx);
      } else {
        region[i] = 3;
        luminance[i] = Math.round(70 + 80 * (0.5 + 0.5 * Math.sin(nx * 17 + ny * 9)));
      }
    }
  }

  const channels = { luminance, mask, hair, accessory, region };
  const blueprint = { width, height, channels };
  const portrait = processPortrait(blueprint);

  const manifest = {
    seed,
    source: { width: Math.round(width * 2), height: Math.round(height * 2), aspect: width / height },
    subject: {
      centroid_norm: { x: 0.5, y: 0.55 },
      max_radius_norm: 0.6,
    },
    hair: { top_norm: 0.1 },
    head: { pivot_norm: { x: 0.5, y: 0.27, span: 0.34 } },
    field: { width, height, channels: [] },
  };

  return { manifest, blueprint, portrait, channels };
}
