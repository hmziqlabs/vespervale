import { Color, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from './util';

/**
 * Everything that changes with the hour lives here. A single `time` value (0-24)
 * is turned into sun/moon directions plus a palette interpolated between hand-tuned
 * keyframes, so the valley slides continuously through dawn, day, dusk and night.
 */

interface Keyframe {
  h: number;
  zenith: number;
  mid: number;
  horizon: number;
  sunGlow: number;
  glowAmt: number;
  cloudLit: number;
  cloudShade: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  leafLit: number;
  leafShade: number;
  exposure: number;
  shadow: number; // grade split-tone (shadows)
  high: number; // grade split-tone (highlights)
  sat: number;
}

const KEYS: Keyframe[] = [
  { h: 0, zenith: 0x050a16, mid: 0x0b1626, horizon: 0x1a2f42, sunGlow: 0x203248, glowAmt: 0, cloudLit: 0x4a6078, cloudShade: 0x0a1320, hemiSky: 0x39567a, hemiGround: 0x0e1a1e, hemiInt: 0.85, leafLit: 0x1f4a52, leafShade: 0x07161c, exposure: 1.05, shadow: 0x0a2a3a, high: 0xb8c8e0, sat: 0.9 },
  { h: 4.6, zenith: 0x08101e, mid: 0x14233a, horizon: 0x2b4560, sunGlow: 0x3a4a6a, glowAmt: 0.05, cloudLit: 0x58708c, cloudShade: 0x0d1828, hemiSky: 0x3e5a80, hemiGround: 0x101c20, hemiInt: 0.85, leafLit: 0x234c54, leafShade: 0x08181e, exposure: 1.05, shadow: 0x0c2c3c, high: 0xc0cce0, sat: 0.92 },
  { h: 5.6, zenith: 0x1b2748, mid: 0x4a4a74, horizon: 0xb7728a, sunGlow: 0xf09a78, glowAmt: 0.5, cloudLit: 0xe8a08c, cloudShade: 0x3a3a60, hemiSky: 0x6a7aa6, hemiGround: 0x2a2a30, hemiInt: 0.95, leafLit: 0x6a8a58, leafShade: 0x1c3030, exposure: 1.05, shadow: 0x1a3550, high: 0xffc8a8, sat: 1.0 },
  { h: 6.5, zenith: 0x3d5a86, mid: 0x9aa0b4, horizon: 0xf0b283, sunGlow: 0xffbf80, glowAmt: 0.85, cloudLit: 0xffd2a8, cloudShade: 0x6a6a88, hemiSky: 0x8fa8c4, hemiGround: 0x4a4a38, hemiInt: 1.0, leafLit: 0xa8b060, leafShade: 0x2c4a34, exposure: 1.0, shadow: 0x1f4560, high: 0xffd8b0, sat: 1.02 },
  { h: 8.5, zenith: 0x6f9ab8, mid: 0xb4c6c8, horizon: 0xe3dcc6, sunGlow: 0xfff0cc, glowAmt: 0.5, cloudLit: 0xfffaf0, cloudShade: 0x9aa8b4, hemiSky: 0xa8c4d8, hemiGround: 0x5c6a40, hemiInt: 1.1, leafLit: 0x9bb56a, leafShade: 0x3a5c3c, exposure: 0.95, shadow: 0x24485a, high: 0xfff0d8, sat: 1.0 },
  { h: 12, zenith: 0x6a98b6, mid: 0xb2c8cc, horizon: 0xe6e3d0, sunGlow: 0xfff6dc, glowAmt: 0.35, cloudLit: 0xffffff, cloudShade: 0x9eacb8, hemiSky: 0xb4cfe0, hemiGround: 0x62703e, hemiInt: 1.15, leafLit: 0x9ab868, leafShade: 0x3a603c, exposure: 0.92, shadow: 0x264c5c, high: 0xfff4de, sat: 1.0 },
  { h: 15.6, zenith: 0x6a90ae, mid: 0xb8c4bc, horizon: 0xeadcb4, sunGlow: 0xffe0a0, glowAmt: 0.55, cloudLit: 0xfff2d8, cloudShade: 0xa0a4a8, hemiSky: 0xa8c0d0, hemiGround: 0x645e38, hemiInt: 1.1, leafLit: 0xaab464, leafShade: 0x3a5a38, exposure: 0.95, shadow: 0x254858, high: 0xffe8c0, sat: 1.02 },
  { h: 17.4, zenith: 0x56709a, mid: 0xc8a79a, horizon: 0xf2b27a, sunGlow: 0xffa860, glowAmt: 1.0, cloudLit: 0xffc096, cloudShade: 0x6a6484, hemiSky: 0x8a94b4, hemiGround: 0x5a4430, hemiInt: 1.0, leafLit: 0xd8a248, leafShade: 0x3c4a30, exposure: 1.0, shadow: 0x23405a, high: 0xffc890, sat: 1.06 },
  { h: 18.3, zenith: 0x363f72, mid: 0x9a6684, horizon: 0xe2703e, sunGlow: 0xff7a3c, glowAmt: 1.1, cloudLit: 0xff9a68, cloudShade: 0x4c4670, hemiSky: 0x6e7498, hemiGround: 0x3e2c2c, hemiInt: 0.95, leafLit: 0xe0803a, leafShade: 0x2c3a38, exposure: 1.02, shadow: 0x1c3452, high: 0xffa468, sat: 1.08 },
  { h: 19.1, zenith: 0x232850, mid: 0x5a4a78, horizon: 0xb8566c, sunGlow: 0xe0607a, glowAmt: 0.7, cloudLit: 0xd8708a, cloudShade: 0x30305a, hemiSky: 0x56648c, hemiGround: 0x2a2228, hemiInt: 0.9, leafLit: 0x9a5a48, leafShade: 0x1a2c34, exposure: 1.05, shadow: 0x162e48, high: 0xe8a0a0, sat: 1.02 },
  { h: 20.2, zenith: 0x0f1530, mid: 0x242c50, horizon: 0x4c4468, sunGlow: 0x6a5078, glowAmt: 0.25, cloudLit: 0x7a6a92, cloudShade: 0x161c38, hemiSky: 0x44608a, hemiGround: 0x161e24, hemiInt: 0.85, leafLit: 0x3c5a5c, leafShade: 0x0c1c24, exposure: 1.05, shadow: 0x0e2c40, high: 0xb8c0e0, sat: 0.95 },
  { h: 21.8, zenith: 0x060b18, mid: 0x0c182a, horizon: 0x1d3246, sunGlow: 0x28384e, glowAmt: 0.05, cloudLit: 0x4c6480, cloudShade: 0x0b1422, hemiSky: 0x3a587c, hemiGround: 0x0e1a1e, hemiInt: 0.85, leafLit: 0x214c54, leafShade: 0x07161c, exposure: 1.05, shadow: 0x0a2a3a, high: 0xb8c8e0, sat: 0.9 },
  { h: 24, zenith: 0x050a16, mid: 0x0b1626, horizon: 0x1a2f42, sunGlow: 0x203248, glowAmt: 0, cloudLit: 0x4a6078, cloudShade: 0x0a1320, hemiSky: 0x39567a, hemiGround: 0x0e1a1e, hemiInt: 0.85, leafLit: 0x1f4a52, leafShade: 0x07161c, exposure: 1.05, shadow: 0x0a2a3a, high: 0xb8c8e0, sat: 0.9 },
];

const COLOR_KEYS = ['zenith', 'mid', 'horizon', 'sunGlow', 'cloudLit', 'cloudShade', 'hemiSky', 'hemiGround', 'leafLit', 'leafShade', 'shadow', 'high'] as const;
type ColorKey = (typeof COLOR_KEYS)[number];

const KEY_COLORS: Record<ColorKey, Color[]> = {} as Record<ColorKey, Color[]>;
for (const k of COLOR_KEYS) KEY_COLORS[k] = KEYS.map((f) => new Color(f[k]));

const DEG = Math.PI / 180;
export const SUN_PEAK = 52 * DEG;
export const MOON_PEAK = 20 * DEG;

export class EnvState {
  hour = 17.67;
  readonly sunDir = new Vector3(0, 1, 0);
  readonly moonDir = new Vector3(0, 1, 0);
  readonly lightDir = new Vector3(0, 1, 0);
  readonly lightColor = new Color();
  lightIntensity = 0;
  sunAmt = 0; // sun visible/lighting weight
  moonAmt = 0;
  day = 1;
  night = 0;
  twilight = 0;
  stars = 0;
  lanterns = 0;
  fireflies = 0;
  glowAmt = 0;
  exposure = 1;
  sat = 1;
  hemiInt = 1;
  fillInt = 0.2;
  readonly fillColor = new Color();
  readonly sunColor = new Color();

  readonly zenith = new Color();
  readonly mid = new Color();
  readonly horizon = new Color();
  readonly sunGlow = new Color();
  readonly cloudLit = new Color();
  readonly cloudShade = new Color();
  readonly hemiSky = new Color();
  readonly hemiGround = new Color();
  readonly leafLit = new Color();
  readonly leafShade = new Color();
  readonly shadow = new Color();
  readonly high = new Color();

  private readonly tmpA = new Color();
  private readonly tmpB = new Color();

  /** Recompute all derived values for an hour in [0, 24). */
  set(hourIn: number): void {
    const h = ((hourIn % 24) + 24) % 24;
    this.hour = h;

    // Sun: rises left-behind, climbs high-left, sets low on the right in front of the camera.
    const a = (h - 6) / 12;
    const sunElev = SUN_PEAK * Math.sin(a * Math.PI);
    const sunAz = (-105 + 115 * a) * DEG;
    this.sunDir.set(Math.sin(sunAz) * Math.cos(sunElev), Math.sin(sunElev), -Math.cos(sunAz) * Math.cos(sunElev));

    // Moon: a flatter arc that peaks right of centre so the river leads toward it.
    const m = ((h - 18 + 24) % 24) / 12;
    const moonElev = MOON_PEAK * Math.sin(m * Math.PI);
    const moonAz = (-45 + 95 * m) * DEG;
    this.moonDir.set(Math.sin(moonAz) * Math.cos(moonElev), Math.sin(moonElev), -Math.cos(moonAz) * Math.cos(moonElev));

    const sy = this.sunDir.y;
    const my = this.moonDir.y;
    this.day = smoothstep(-0.05, 0.3, sy);
    this.night = 1 - smoothstep(-0.28, 0.02, sy);
    this.twilight = Math.exp(-Math.pow((sy + 0.03) / 0.2, 2));
    this.stars = smoothstep(-0.06, -0.3, sy);
    this.lanterns = smoothstep(0.1, -0.1, sy);
    this.fireflies = smoothstep(0.06, -0.14, sy);

    // palette
    const f = h / 24;
    void f;
    let i = 0;
    while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++;
    const k0 = KEYS[i];
    const k1 = KEYS[i + 1];
    const t0 = (h - k0.h) / (k1.h - k0.h);
    const t = t0 * t0 * (3 - 2 * t0);
    for (const c of COLOR_KEYS) (this[c] as Color).lerpColors(KEY_COLORS[c][i], KEY_COLORS[c][i + 1], t);
    this.glowAmt = lerp(k0.glowAmt, k1.glowAmt, t);
    this.hemiInt = lerp(k0.hemiInt, k1.hemiInt, t);
    this.exposure = lerp(k0.exposure, k1.exposure, t);
    this.sat = lerp(k0.sat, k1.sat, t);

    // direct light: sun by day, moon by night, crossfaded through twilight
    const sunVis = smoothstep(-0.02, 0.22, sy);
    const moonVis = smoothstep(-0.02, 0.16, my) * (1 - sunVis);
    this.sunAmt = sunVis;
    this.moonAmt = moonVis;
    const sunI = 3.1 * Math.pow(smoothstep(-0.02, 0.5, sy), 0.7);
    const moonI = 0.85 * moonVis;
    // low sun = amber, high sun = warm white
    const low = 1 - smoothstep(0.05, 0.5, sy);
    this.sunColor.setRGB(1.0, lerp(0.93, 0.5, low), lerp(0.82, 0.2, low * low));
    this.tmpA.copy(this.sunColor).multiplyScalar(sunI);
    this.tmpB.setHex(0x8fa8d8).multiplyScalar(moonI);
    const total = sunI + moonI;
    this.lightColor.copy(this.tmpA).add(this.tmpB);
    this.lightIntensity = Math.max(total, 1e-4);
    this.lightColor.multiplyScalar(1 / this.lightIntensity); // normalise: colour ∈ [0,1], intensity separate
    this.lightDir.copy(this.sunDir).multiplyScalar(sunI).addScaledVector(this.moonDir, moonI);
    if (this.lightDir.lengthSq() < 1e-6) this.lightDir.copy(this.sunDir);
    this.lightDir.normalize();

    // camera-side fill keeps faces readable when the key is behind the subject
    this.fillInt = lerp(0.28, 0.4, this.day) * (0.35 + 0.65 * Math.max(this.day, 0.4));
    this.fillColor.copy(this.hemiSky).lerp(this.sunColor, this.day * 0.35);
    void clamp;
  }
}
