import { Color } from 'three';

// Palette is authored in sRGB and sampled continuously. Keys sit at emotional
// pivots of the day, not mechanical hour marks.
export interface Palette {
  zenith: Color;
  mid: Color;
  horizon: Color;
  below: Color;
  haze: Color;
  sun: Color;
  moon: Color;
  cloudLit: Color;
  cloudShade: Color;
  fog: Color;
  hemiSky: Color;
  hemiGround: Color;
  waterShallow: Color;
  waterDeep: Color;
  gradeShadow: Color;
  gradeHigh: Color;
  leafTint: Color;
  grassTint: Color;
  fogDensity: number;
  sunIntensity: number;
  moonIntensity: number;
  hemiIntensity: number;
  stars: number;
  lantern: number;
  firefly: number;
  exposure: number;
  split: number;
  saturation: number;
  contrast: number;
  cloudAmount: number;
}

interface Keyframe extends Palette {
  t: number;
}

const C = (hex: string): Color => new Color(hex);

const keys: Keyframe[] = [
  {
    t: 0,
    zenith: C('#02070f'), mid: C('#061321'), horizon: C('#0b1e2b'),
    below: C('#060f16'), haze: C('#112c37'),
    sun: C('#a9c4e8'), moon: C('#e6eef3'),
    cloudLit: C('#172936'), cloudShade: C('#050a10'),
    fog: C('#081720'), hemiSky: C('#17344d'), hemiGround: C('#060d0e'),
    waterShallow: C('#0e2932'), waterDeep: C('#020b13'),
    gradeShadow: C('#12303b'), gradeHigh: C('#e0b076'),
    leafTint: C('#98b0a8'), grassTint: C('#9aab98'),
    fogDensity: 0.0046, sunIntensity: 0, moonIntensity: 0.56, hemiIntensity: 0.32,
    stars: 1, lantern: 1, firefly: 1, exposure: 1.1, split: 0.5,
    saturation: 0.92, contrast: 1.05, cloudAmount: 0.3
  },
  {
    t: 4.6,
    zenith: C('#08111e'), mid: C('#0f2030'), horizon: C('#1c2b36'),
    below: C('#08131a'), haze: C('#1b3039'),
    sun: C('#c3ccd3'), moon: C('#d5e1ea'),
    cloudLit: C('#344654'), cloudShade: C('#101b26'),
    fog: C('#12222c'), hemiSky: C('#27455c'), hemiGround: C('#081011'),
    waterShallow: C('#12292f'), waterDeep: C('#030c13'),
    gradeShadow: C('#193743'), gradeHigh: C('#dfb486'),
    leafTint: C('#a8beb5'), grassTint: C('#a8b8a4'),
    fogDensity: 0.0062, sunIntensity: 0, moonIntensity: 0.48, hemiIntensity: 0.38,
    stars: 0.62, lantern: 1, firefly: 0.7, exposure: 1.1, split: 0.5,
    saturation: 0.92, contrast: 1.04, cloudAmount: 0.42
  },
  {
    t: 5.6,
    zenith: C('#263a52'), mid: C('#4d5264'), horizon: C('#9d6d64'),
    below: C('#1b242b'), haze: C('#6d5c58'),
    sun: C('#f2b48e'), moon: C('#d7e2e8'),
    cloudLit: C('#b98276'), cloudShade: C('#3b3944'),
    fog: C('#6a5b5b'), hemiSky: C('#6d7d8b'), hemiGround: C('#141716'),
    waterShallow: C('#31423c'), waterDeep: C('#0c1922'),
    gradeShadow: C('#253a4a'), gradeHigh: C('#f0bc8c'),
    leafTint: C('#c9cfc0'), grassTint: C('#c6c8b0'),
    fogDensity: 0.0064, sunIntensity: 0.7, moonIntensity: 0.15, hemiIntensity: 0.48,
    stars: 0.2, lantern: 0.62, firefly: 0.12, exposure: 1.13, split: 0.4,
    saturation: 0.94, contrast: 1.02, cloudAmount: 0.7
  },
  {
    t: 6.7,
    zenith: C('#577184'), mid: C('#88939a'), horizon: C('#e2bd9b'),
    below: C('#383e3a'), haze: C('#b39b83'),
    sun: C('#ffd2a2'), moon: C('#d7e2e8'),
    cloudLit: C('#e5b58d'), cloudShade: C('#6f6f74'),
    fog: C('#b7ac9b'), hemiSky: C('#9aabb2'), hemiGround: C('#232620'),
    waterShallow: C('#3d5449'), waterDeep: C('#0d242b'),
    gradeShadow: C('#28414d'), gradeHigh: C('#f2c795'),
    leafTint: C('#f2f0dc'), grassTint: C('#efedd6'),
    fogDensity: 0.0058, sunIntensity: 2.0, moonIntensity: 0.02, hemiIntensity: 0.68,
    stars: 0, lantern: 0.3, firefly: 0, exposure: 1.08, split: 0.3,
    saturation: 0.98, contrast: 1.01, cloudAmount: 0.68
  },
  {
    t: 8.5,
    zenith: C('#78929e'), mid: C('#a1b2b0'), horizon: C('#dcdcc7'),
    below: C('#4a4e42'), haze: C('#bcbfa9'),
    sun: C('#ffe8be'), moon: C('#d7e2e8'),
    cloudLit: C('#f0ead8'), cloudShade: C('#919c99'),
    fog: C('#c4cbb8'), hemiSky: C('#b2c2c4'), hemiGround: C('#303329'),
    waterShallow: C('#436355'), waterDeep: C('#0e2a2f'),
    gradeShadow: C('#2b4a50'), gradeHigh: C('#efd1a0'),
    leafTint: C('#ffffff'), grassTint: C('#f8f8e8'),
    fogDensity: 0.0048, sunIntensity: 2.65, moonIntensity: 0, hemiIntensity: 0.82,
    stars: 0, lantern: 0, firefly: 0, exposure: 1.04, split: 0.25,
    saturation: 1.0, contrast: 1.0, cloudAmount: 0.62
  },
  {
    t: 12.5,
    zenith: C('#6f8e9c'), mid: C('#9cb1b1'), horizon: C('#dfe3d2'),
    below: C('#535645'), haze: C('#c7cdb9'),
    sun: C('#fff1d4'), moon: C('#d7e2e8'),
    cloudLit: C('#f4f2e4'), cloudShade: C('#98a4a0'),
    fog: C('#ccd4c2'), hemiSky: C('#bccdcd'), hemiGround: C('#34372b'),
    waterShallow: C('#45685a'), waterDeep: C('#0d2b30'),
    gradeShadow: C('#2c4b50'), gradeHigh: C('#f0d6a8'),
    leafTint: C('#ffffff'), grassTint: C('#ffffff'),
    fogDensity: 0.0042, sunIntensity: 2.95, moonIntensity: 0, hemiIntensity: 0.9,
    stars: 0, lantern: 0, firefly: 0, exposure: 1.02, split: 0.22,
    saturation: 1.0, contrast: 1.0, cloudAmount: 0.6
  },
  {
    t: 15.4,
    zenith: C('#78919b'), mid: C('#a3afa8'), horizon: C('#e6ddc6'),
    below: C('#555442'), haze: C('#d1c5aa'),
    sun: C('#ffe2b2'), moon: C('#d7e2e8'),
    cloudLit: C('#f2e5cc'), cloudShade: C('#9a9d93'),
    fog: C('#d0c9b1'), hemiSky: C('#c0c5bc'), hemiGround: C('#38382b'),
    waterShallow: C('#4c6759'), waterDeep: C('#1e3839'),
    gradeShadow: C('#2f4a4c'), gradeHigh: C('#efd0a0'),
    leafTint: C('#fdfbea'), grassTint: C('#fbf6df'),
    fogDensity: 0.0046, sunIntensity: 2.75, moonIntensity: 0, hemiIntensity: 0.85,
    stars: 0, lantern: 0, firefly: 0, exposure: 1.04, split: 0.28,
    saturation: 1.0, contrast: 1.0, cloudAmount: 0.62
  },
  {
    t: 17.1,
    zenith: C('#667f8a'), mid: C('#98a09a'), horizon: C('#ebc59d'),
    below: C('#5a4f3d'), haze: C('#d9b58f'),
    sun: C('#ffc88d'), moon: C('#d7e2e8'),
    cloudLit: C('#f2cfae'), cloudShade: C('#8e8d8b'),
    fog: C('#c4b7a0'), hemiSky: C('#c4bcac'), hemiGround: C('#3c3528'),
    waterShallow: C('#4a5f50'), waterDeep: C('#0e282e'),
    gradeShadow: C('#35484a'), gradeHigh: C('#f4c48d'),
    leafTint: C('#fff3d6'), grassTint: C('#f7e9c8'),
    fogDensity: 0.005, sunIntensity: 2.6, moonIntensity: 0, hemiIntensity: 0.76,
    stars: 0, lantern: 0.04, firefly: 0.02, exposure: 1.06, split: 0.34,
    saturation: 1.02, contrast: 1.0, cloudAmount: 0.66
  },
  {
    t: 17.7,
    zenith: C('#617986'), mid: C('#929795'), horizon: C('#e9b98f'),
    below: C('#5c4c3a'), haze: C('#d9ad86'),
    sun: C('#ffbe7e'), moon: C('#d7e2e8'),
    cloudLit: C('#efc5a6'), cloudShade: C('#86878a'),
    fog: C('#c2b39d'), hemiSky: C('#c0b6a5'), hemiGround: C('#3c3326'),
    waterShallow: C('#465b4d'), waterDeep: C('#0d272e'),
    gradeShadow: C('#394847'), gradeHigh: C('#f3c08b'),
    leafTint: C('#ffefcf'), grassTint: C('#f4e3c1'),
    fogDensity: 0.0052, sunIntensity: 2.45, moonIntensity: 0, hemiIntensity: 0.72,
    stars: 0, lantern: 0.1, firefly: 0.05, exposure: 1.07, split: 0.38,
    saturation: 1.03, contrast: 1.0, cloudAmount: 0.68
  },
  {
    t: 18.6,
    zenith: C('#475b70'), mid: C('#7a7681'), horizon: C('#d98f66'),
    below: C('#4b3c35'), haze: C('#bf8065'),
    sun: C('#ff9a5c'), moon: C('#d7e2e8'),
    cloudLit: C('#dca080'), cloudShade: C('#6f6a74'),
    fog: C('#a48a7c'), hemiSky: C('#a29496'), hemiGround: C('#2d2822'),
    waterShallow: C('#40544a'), waterDeep: C('#0b2329'),
    gradeShadow: C('#3a424b'), gradeHigh: C('#efab72'),
    leafTint: C('#f6ddbd'), grassTint: C('#e7d0ac'),
    fogDensity: 0.0058, sunIntensity: 1.6, moonIntensity: 0.05, hemiIntensity: 0.56,
    stars: 0.06, lantern: 0.55, firefly: 0.3, exposure: 1.09, split: 0.44,
    saturation: 1.02, contrast: 1.01, cloudAmount: 0.7
  },
  {
    t: 19.5,
    zenith: C('#283c55'), mid: C('#555b70'), horizon: C('#966a6f'),
    below: C('#302c31'), haze: C('#7e5f64'),
    sun: C('#e8875f'), moon: C('#cfdce6'),
    cloudLit: C('#9a727b'), cloudShade: C('#494654'),
    fog: C('#6b5c68'), hemiSky: C('#718091'), hemiGround: C('#1c1c20'),
    waterShallow: C('#2a4043'), waterDeep: C('#0a1a22'),
    gradeShadow: C('#303a4b'), gradeHigh: C('#d99b72'),
    leafTint: C('#cfc6b9'), grassTint: C('#bbb7a4'),
    fogDensity: 0.0062, sunIntensity: 0.35, moonIntensity: 0.22, hemiIntensity: 0.44,
    stars: 0.34, lantern: 0.86, firefly: 0.72, exposure: 1.12, split: 0.48,
    saturation: 0.98, contrast: 1.02, cloudAmount: 0.68
  },
  {
    t: 20.3,
    zenith: C('#101f35'), mid: C('#233449'), horizon: C('#41525f'),
    below: C('#111b23'), haze: C('#334955'),
    sun: C('#aebfd4'), moon: C('#d3e0e9'),
    cloudLit: C('#495e6d'), cloudShade: C('#1c2835'),
    fog: C('#2d414c'), hemiSky: C('#38536a'), hemiGround: C('#0c1214'),
    waterShallow: C('#132f37'), waterDeep: C('#030d16'),
    gradeShadow: C('#223846'), gradeHigh: C('#cf9d70'),
    leafTint: C('#b4c8bf'), grassTint: C('#adbba6'),
    fogDensity: 0.006, sunIntensity: 0, moonIntensity: 0.46, hemiIntensity: 0.38,
    stars: 0.7, lantern: 1, firefly: 0.9, exposure: 1.16, split: 0.5,
    saturation: 0.92, contrast: 1.03, cloudAmount: 0.64
  },
  {
    t: 21.5,
    zenith: C('#02070f'), mid: C('#061321'), horizon: C('#0b1e2b'),
    below: C('#060f16'), haze: C('#112c37'),
    sun: C('#a9c4e8'), moon: C('#e6eef3'),
    cloudLit: C('#172936'), cloudShade: C('#050a10'),
    fog: C('#081720'), hemiSky: C('#17344d'), hemiGround: C('#060d0e'),
    waterShallow: C('#0e2932'), waterDeep: C('#020b13'),
    gradeShadow: C('#12303b'), gradeHigh: C('#e0b076'),
    leafTint: C('#98b0a8'), grassTint: C('#9aab98'),
    fogDensity: 0.0046, sunIntensity: 0, moonIntensity: 0.56, hemiIntensity: 0.32,
    stars: 1, lantern: 1, firefly: 1, exposure: 1.1, split: 0.5,
    saturation: 0.92, contrast: 1.05, cloudAmount: 0.3
  },
  {
    t: 24,
    zenith: C('#02070f'), mid: C('#061321'), horizon: C('#0b1e2b'),
    below: C('#060f16'), haze: C('#112c37'),
    sun: C('#a9c4e8'), moon: C('#e6eef3'),
    cloudLit: C('#172936'), cloudShade: C('#050a10'),
    fog: C('#081720'), hemiSky: C('#17344d'), hemiGround: C('#060d0e'),
    waterShallow: C('#0e2932'), waterDeep: C('#020b13'),
    gradeShadow: C('#12303b'), gradeHigh: C('#e0b076'),
    leafTint: C('#98b0a8'), grassTint: C('#9aab98'),
    fogDensity: 0.0046, sunIntensity: 0, moonIntensity: 0.56, hemiIntensity: 0.32,
    stars: 1, lantern: 1, firefly: 1, exposure: 1.1, split: 0.5,
    saturation: 0.92, contrast: 1.05, cloudAmount: 0.3
  }
];

export function createPalette(): Palette {
  return {
    zenith: new Color(), mid: new Color(), horizon: new Color(), below: new Color(),
    haze: new Color(), sun: new Color(), moon: new Color(), cloudLit: new Color(),
    cloudShade: new Color(), fog: new Color(), hemiSky: new Color(), hemiGround: new Color(),
    waterShallow: new Color(), waterDeep: new Color(), gradeShadow: new Color(),
    gradeHigh: new Color(), leafTint: new Color(), grassTint: new Color(),
    fogDensity: 0, sunIntensity: 0, moonIntensity: 0, hemiIntensity: 0,
    stars: 0, lantern: 0, firefly: 0, exposure: 1, split: 0, saturation: 1,
    contrast: 1, cloudAmount: 0
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smoother = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** Mutates `out`. Safe to call every frame. */
export function samplePalette(hours: number, out: Palette): Palette {
  const t = ((hours % 24) + 24) % 24;
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1].t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const raw = (t - a.t) / Math.max(0.0001, b.t - a.t);
  const k = smoother(Math.min(1, Math.max(0, raw)));

  out.zenith.copy(a.zenith).lerp(b.zenith, k);
  out.mid.copy(a.mid).lerp(b.mid, k);
  out.horizon.copy(a.horizon).lerp(b.horizon, k);
  out.below.copy(a.below).lerp(b.below, k);
  out.haze.copy(a.haze).lerp(b.haze, k);
  out.sun.copy(a.sun).lerp(b.sun, k);
  out.moon.copy(a.moon).lerp(b.moon, k);
  out.cloudLit.copy(a.cloudLit).lerp(b.cloudLit, k);
  out.cloudShade.copy(a.cloudShade).lerp(b.cloudShade, k);
  out.fog.copy(a.fog).lerp(b.fog, k);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, k);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, k);
  out.waterShallow.copy(a.waterShallow).lerp(b.waterShallow, k);
  out.waterDeep.copy(a.waterDeep).lerp(b.waterDeep, k);
  out.gradeShadow.copy(a.gradeShadow).lerp(b.gradeShadow, k);
  out.gradeHigh.copy(a.gradeHigh).lerp(b.gradeHigh, k);
  out.leafTint.copy(a.leafTint).lerp(b.leafTint, k);
  out.grassTint.copy(a.grassTint).lerp(b.grassTint, k);

  out.fogDensity = lerp(a.fogDensity, b.fogDensity, k);
  out.sunIntensity = lerp(a.sunIntensity, b.sunIntensity, k);
  out.moonIntensity = lerp(a.moonIntensity, b.moonIntensity, k);
  out.hemiIntensity = lerp(a.hemiIntensity, b.hemiIntensity, k);
  out.stars = lerp(a.stars, b.stars, k);
  out.lantern = lerp(a.lantern, b.lantern, k);
  out.firefly = lerp(a.firefly, b.firefly, k);
  out.exposure = lerp(a.exposure, b.exposure, k);
  out.split = lerp(a.split, b.split, k);
  out.saturation = lerp(a.saturation, b.saturation, k);
  out.contrast = lerp(a.contrast, b.contrast, k);
  out.cloudAmount = lerp(a.cloudAmount, b.cloudAmount, k);
  return out;
}
