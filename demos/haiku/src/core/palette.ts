import { Color } from 'three';
import { clamp } from './math';
import type { Solar } from './solar';

/** Sky, light and material colours for one mood, as sRGB hex. */
export interface Palette {
  zenith: string; horizon: string; haze: string;
  sun: string; moon: string; key: string;
  hemiSky: string; hemiGround: string;
  mountLit: string; mountShade: string; snow: string;
  grass: string; leaf: string; rock: string;
  waterShallow: string; waterDeep: string; foam: string;
  cloudLit: string; cloudShade: string; mist: string; lantern: string;
}

export type PaletteKey = keyof Palette;

const DAY: Palette = {
  zenith: '#84a4ae', horizon: '#efe6cf', haze: '#e3e0c8',
  sun: '#fff1d4', moon: '#cfdcf0', key: '#ffe2b8',
  hemiSky: '#b5c7c4', hemiGround: '#55523a',
  mountLit: '#8c9d92', mountShade: '#505f5f', snow: '#f3efe2',
  grass: '#ffffff', leaf: '#e5f0b8', rock: '#8c8a7c',
  waterShallow: '#5b9488', waterDeep: '#1c4450', foam: '#e8efe6',
  cloudLit: '#fff7e8', cloudShade: '#b2c0bf', mist: '#e9ebdd', lantern: '#ffbe6a',
};

const DUSK: Palette = {
  zenith: '#4a4d70', horizon: '#f0a06c', haze: '#d88e78',
  sun: '#ffab62', moon: '#cbb8e4', key: '#ff9a55',
  hemiSky: '#7f6e98', hemiGround: '#3f2b27',
  mountLit: '#b98479', mountShade: '#4b384d', snow: '#f4cdb0',
  grass: '#f2c59b', leaf: '#ffb070', rock: '#7d5f60',
  waterShallow: '#a0786e', waterDeep: '#2d2d4d', foam: '#f5dccb',
  cloudLit: '#ffc48e', cloudShade: '#6d5a7d', mist: '#e9b59b', lantern: '#ffa24c',
};

const NIGHT: Palette = {
  zenith: '#060c1b', horizon: '#183242', haze: '#2c4b59',
  sun: '#000000', moon: '#d5e3ff', key: '#8fb3ff',
  hemiSky: '#203a5a', hemiGround: '#0d1620',
  mountLit: '#2c4a58', mountShade: '#0c1722', snow: '#9db6cf',
  grass: '#72a4aa', leaf: '#58a39e', rock: '#2e3a44',
  waterShallow: '#1f5162', waterDeep: '#06121f', foam: '#7fa4b0',
  cloudLit: '#3e5778', cloudShade: '#0d1828', mist: '#4f7281', lantern: '#ffb866',
};

const KEYS = Object.keys(DAY) as PaletteKey[];

function toColors(p: Palette): Record<PaletteKey, Color> {
  const out = {} as Record<PaletteKey, Color>;
  for (const k of KEYS) out[k] = new Color(p[k]);
  return out;
}

const DAY_C = toColors(DAY);
const DUSK_C = toColors(DUSK);
const NIGHT_C = toColors(NIGHT);

/**
 * The live blend of day, dusk and night. Recomputed every frame from the solar
 * state, so every colour moves continuously with the clock.
 */
export class Atmosphere {
  readonly c: Record<PaletteKey, Color>;
  /** HDR sun colour (intensity baked in so bloom catches the disc). */
  readonly sunHDR = new Color();
  readonly moonHDR = new Color();
  keyIntensity = 0;
  hemiIntensity = 0;
  starAmount = 0;
  cloudCover = 0.5;
  lanternAmount = 0;
  fireflyAmount = 0;
  duskAmount = 0;
  nightAmount = 0;

  constructor() {
    const c = {} as Record<PaletteKey, Color>;
    for (const k of KEYS) c[k] = new Color();
    this.c = c;
  }

  update(s: Solar): void {
    const { dayW, duskW, nightW } = s;
    for (const k of KEYS) {
      const a = DAY_C[k], b = DUSK_C[k], n = NIGHT_C[k];
      this.c[k].setRGB(
        a.r * dayW + b.r * duskW + n.r * nightW,
        a.g * dayW + b.g * duskW + n.g * nightW,
        a.b * dayW + b.b * duskW + n.b * nightW,
      );
    }
    this.sunHDR.copy(this.c.sun).multiplyScalar(7.2 * dayW + 5.6 * duskW);
    this.moonHDR.copy(this.c.moon).multiplyScalar(1.0 * nightW + 0.18 * duskW);
    this.keyIntensity = 2.7 * dayW + 2.1 * duskW + 0.6 * nightW;
    this.hemiIntensity = 1.1 * dayW + 0.95 * duskW + 0.6 * nightW;
    this.starAmount = nightW;
    this.nightAmount = nightW;
    this.duskAmount = duskW;
    this.cloudCover = 0.42 + 0.28 * duskW;
    this.lanternAmount = clamp(nightW + duskW * 0.55, 0, 1);
    this.fireflyAmount = clamp(nightW + duskW * 0.45, 0, 1);
  }
}
