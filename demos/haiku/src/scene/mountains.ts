import { BufferGeometry, Color, Float32BufferAttribute, Mesh, Scene, ShaderMaterial, Vector3 } from 'three';
import { lerp, clamp, smoothstep } from '../core/math';
import { fbm, ridged } from '../core/noise';
import { MOUNTAIN_FRAG, MOUNTAIN_VERT } from '../shaders/mountains';
import type { Atmosphere } from '../core/palette';
import type { Solar } from '../core/solar';

interface Peak { x: number; h: number; w: number }
interface LayerSpec { z: number; seed: number; lo: number; hi: number; fog: number; snow: number; peaks: Peak[] }

/** Five ranges from near to far. Atmospheric fog rises with distance until the last range dissolves into the sky. */
const LAYERS: LayerSpec[] = [
  { z: -132, seed: 3, lo: 14, hi: 34, fog: 0.22, snow: 0.0, peaks: [{ x: -60, h: 9, w: 16 }, { x: 46, h: 8, w: 14 }] },
  { z: -198, seed: 17, lo: 26, hi: 54, fog: 0.4, snow: 0.2, peaks: [{ x: 30, h: 22, w: 18 }, { x: -130, h: 14, w: 20 }] },
  { z: -284, seed: 29, lo: 46, hi: 86, fog: 0.58, snow: 0.6, peaks: [{ x: -70, h: 34, w: 26 }, { x: 98, h: 30, w: 24 }] },
  { z: -380, seed: 41, lo: 70, hi: 124, fog: 0.74, snow: 0.7, peaks: [{ x: 12, h: 40, w: 36 }, { x: -160, h: 34, w: 30 }] },
  { z: -548, seed: 53, lo: 100, hi: 164, fog: 0.92, snow: 0.55, peaks: [{ x: -40, h: 70, w: 60 }, { x: 170, h: 60, w: 60 }] },
];

const X_MIN = -760;
const X_MAX = 760;
const COLS = 1520;
const BOTTOM = -90;

/** Ridge height at x. The western side falls to lowland, leaving a gap the sun can set through. */
function profile(x: number, L: LayerSpec): number {
  const mass = fbm(x * 0.0045, 0, 0, 3, L.seed);
  const crest = ridged(x * 0.011, 0, 0, 5, L.seed + 9);
  let h = lerp(L.lo, L.hi, clamp(mass * 0.55 + crest * 0.6, 0, 1));
  for (const p of L.peaks) {
    const q = (x - p.x) / p.w;
    h += p.h * Math.exp(-q * q);
  }
  h *= lerp(1, 0.05, smoothstep(-18, -62, x));
  return Math.max(h, -2);
}

function buildLayer(L: LayerSpec): BufferGeometry {
  const pos: number[] = [];
  const slope: number[] = [];
  const tops: number[] = [];
  const idx: number[] = [];
  const step = (X_MAX - X_MIN) / COLS;
  for (let i = 0; i <= COLS; i++) {
    const x = X_MIN + i * step;
    const h = profile(x, L);
    const sl = (profile(x + 0.8, L) - profile(x - 0.8, L)) / 1.6;
    pos.push(x, h, L.z, x, BOTTOM, L.z);
    slope.push(sl, sl);
    tops.push(h, h);
  }
  for (let i = 0; i < COLS; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    idx.push(a, b, c, c, b, d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aSlope', new Float32BufferAttribute(slope, 1));
  g.setAttribute('aTop', new Float32BufferAttribute(tops, 1));
  g.setIndex(idx);
  return g;
}

export interface Mountains {
  readonly meshes: Mesh[];
  update(atmo: Atmosphere, solar: Solar): void;
}

export function createMountains(scene: Scene): Mountains {
  const meshes: Mesh[] = [];
  const materials: ShaderMaterial[] = [];
  for (const L of LAYERS) {
    const material = new ShaderMaterial({
      uniforms: {
        uLit: { value: new Color() },
        uShade: { value: new Color() },
        uHaze: { value: new Color() },
        uKeyDir: { value: new Vector3(0, 1, 0) },
        uSnow: { value: new Color() },
        uFog: { value: L.fog },
        uSnowLine: { value: L.hi * 0.7 },
        uSnowAmt: { value: L.snow },
      },
      vertexShader: MOUNTAIN_VERT,
      fragmentShader: MOUNTAIN_FRAG,
    });
    const mesh = new Mesh(buildLayer(L), material);
    mesh.frustumCulled = false;
    scene.add(mesh);
    meshes.push(mesh);
    materials.push(material);
  }
  return {
    meshes,
    update(atmo, solar) {
      for (const m of materials) {
        const u = m.uniforms;
        (u.uLit.value as Color).copy(atmo.c.mountLit);
        (u.uShade.value as Color).copy(atmo.c.mountShade);
        (u.uHaze.value as Color).copy(atmo.c.horizon);
        (u.uSnow.value as Color).copy(atmo.c.snow);
        (u.uKeyDir.value as Vector3).copy(solar.keyDir);
      }
    },
  };
}
