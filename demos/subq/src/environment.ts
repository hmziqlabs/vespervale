import * as THREE from 'three';

export interface PaletteKey {
  h: number;
  skyTop: number;
  skyHorizon: number;
  skyGlow: number;
  fog: number;
  sun: number;
  moon: number;
  ambient: number;
  ground: number;
  mountain: number;
  waterDeep: number;
  waterShallow: number;
  lantern: number;
  grass: number;
}

const KEYS: PaletteKey[] = [
  { h: 0, skyTop: 0x070c1a, skyHorizon: 0x18223a, skyGlow: 0x2a3450, fog: 0x121a2b, sun: 0xffd9a0, moon: 0xdfe8ff, ambient: 0x2a3450, ground: 0x1a2434, mountain: 0x1b2536, waterDeep: 0x0b1524, waterShallow: 0x22324a, lantern: 0xffb46a, grass: 0x1e2c2c },
  { h: 5.0, skyTop: 0x0e1830, skyHorizon: 0x2c2e46, skyGlow: 0x4a3c52, fog: 0x1e2436, sun: 0xffcf9a, moon: 0xc9d6f2, ambient: 0x2c3448, ground: 0x18202c, mountain: 0x1a2232, waterDeep: 0x0c1420, waterShallow: 0x22304a, lantern: 0xffc07a, grass: 0x1e2c2c },
  { h: 6.4, skyTop: 0x2b3558, skyHorizon: 0xd08068, skyGlow: 0xe8a070, fog: 0x6a5160, sun: 0xffb27a, moon: 0xbfcde8, ambient: 0x5a4a55, ground: 0x2a2030, mountain: 0x3a3044, waterDeep: 0x1a2436, waterShallow: 0x5a4a58, lantern: 0xffb070, grass: 0x2a3030 },
  { h: 8.5, skyTop: 0x6d8ab5, skyHorizon: 0xe8cba8, skyGlow: 0xf2d6b0, fog: 0xb8aaa0, sun: 0xffe2b8, moon: 0xd6e0f4, ambient: 0x9aa0a8, ground: 0x444c34, mountain: 0x6a6a74, waterDeep: 0x2a4056, waterShallow: 0x8a96a0, lantern: 0xffd0a0, grass: 0x4a5540 },
  { h: 12, skyTop: 0x7fa8d6, skyHorizon: 0xdfe8ef, skyGlow: 0xf4efe2, fog: 0xc4ccd4, sun: 0xfff4e0, moon: 0xe4ecfa, ambient: 0xb0b8c0, ground: 0x4a5238, mountain: 0x7c8494, waterDeep: 0x2e4a64, waterShallow: 0x9aa8b4, lantern: 0xffe0b0, grass: 0x55603f },
  { h: 16.5, skyTop: 0x6f8fbf, skyHorizon: 0xf0cf9e, skyGlow: 0xf6d8a8, fog: 0xc0ae98, sun: 0xffe0a8, moon: 0xd8e2f4, ambient: 0xa09a92, ground: 0x464a36, mountain: 0x707684, waterDeep: 0x2a4158, waterShallow: 0x8e98a0, lantern: 0xffc890, grass: 0x4c5540 },
  { h: 19.2, skyTop: 0x3b2f52, skyHorizon: 0xe08a5a, skyGlow: 0xe89a68, fog: 0x6a4a4a, sun: 0xff9a5a, moon: 0xc8d2ea, ambient: 0x50404a, ground: 0x2a2030, mountain: 0x3a2e40, waterDeep: 0x16202e, waterShallow: 0x4a3a44, lantern: 0xffa860, grass: 0x2a2c28 },
  { h: 20.6, skyTop: 0x191a33, skyHorizon: 0x5a3f5c, skyGlow: 0x7a4a5a, fog: 0x2a2234, sun: 0xffb07a, moon: 0xd4dcf4, ambient: 0x2a2838, ground: 0x141420, mountain: 0x1e1c2c, waterDeep: 0x0a1220, waterShallow: 0x222a3c, lantern: 0xffb070, grass: 0x1a2020 },
  { h: 22, skyTop: 0x070c1a, skyHorizon: 0x161f34, skyGlow: 0x28324c, fog: 0x111828, sun: 0xffd0a0, moon: 0xdce6ff, ambient: 0x28324c, ground: 0x182230, mountain: 0x192333, waterDeep: 0x0a1422, waterShallow: 0x203046, lantern: 0xffb46a, grass: 0x1c2a2a },
  { h: 24, skyTop: 0x070c1a, skyHorizon: 0x18223a, skyGlow: 0x2a3450, fog: 0x121a2b, sun: 0xffd9a0, moon: 0xdfe8ff, ambient: 0x2a3450, ground: 0x1a2434, mountain: 0x1b2536, waterDeep: 0x0b1524, waterShallow: 0x22324a, lantern: 0xffb46a, grass: 0x1e2c2c },
];

const COLOR_FIELDS = [
  'skyTop', 'skyHorizon', 'skyGlow', 'fog', 'sun', 'moon', 'ambient', 'ground',
  'mountain', 'waterDeep', 'waterShallow', 'lantern', 'grass',
] as const;

type ColorField = (typeof COLOR_FIELDS)[number];

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};

export const TAU = Math.PI * 2;

export class Environment {
  hour = 19.7;
  readonly sunDir = new THREE.Vector3();
  readonly moonDir = new THREE.Vector3();
  sunElevation = 0;
  moonElevation = 0;
  dayFactor = 0;
  nightFactor = 1;
  colors: Record<ColorField, THREE.Color> = {} as Record<ColorField, THREE.Color>;
  private a = new THREE.Color();
  private b = new THREE.Color();

  constructor() {
    for (const f of COLOR_FIELDS) this.colors[f] = new THREE.Color();
    this.update(0);
  }

  setHour(hour: number) {
    this.hour = ((hour % 24) + 24) % 24;
  }

  private sample(field: ColorField, h: number, out: THREE.Color) {
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].h <= h) i++;
    const k0 = KEYS[i];
    const k1 = KEYS[i + 1];
    const t = smooth((h - k0.h) / (k1.h - k0.h || 1));
    this.a.setHex(k0[field]);
    this.b.setHex(k1[field]);
    out.copy(this.a).lerp(this.b, t);
  }

  update(dt: number) {
    void dt;
    const h = this.hour;
    for (const f of COLOR_FIELDS) this.sample(f, h, this.colors[f]);

    const sunTheta = ((h - 6) / 24) * TAU;
    this.sunDir.set(Math.cos(sunTheta), Math.sin(sunTheta), -0.26).normalize();
    const moonTheta = ((h - 18) / 24) * TAU;
    this.moonDir.set(Math.cos(moonTheta), Math.sin(moonTheta), 0.3).normalize();

    this.sunElevation = this.sunDir.y;
    this.moonElevation = this.moonDir.y;
    this.dayFactor = smooth((this.sunElevation + 0.06) / 0.5);
    this.nightFactor = smooth((this.moonElevation + 0.05) / 0.45) * (1 - this.dayFactor);
  }

  phaseName(): string {
    const h = this.hour;
    if (h < 4.5 || h >= 22.5) return 'deep night';
    if (h < 6) return 'first light';
    if (h < 8) return 'dawn';
    if (h < 11) return 'morning';
    if (h < 15) return 'high sun';
    if (h < 18) return 'afternoon';
    if (h < 19.6) return 'sunset';
    if (h < 21.5) return 'dusk';
    return 'nightfall';
  }

  clock(): string {
    const total = Math.round(this.hour * 60);
    const hh = Math.floor(total / 60) % 24;
    const mm = total % 60;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
}
