import { CatmullRomCurve3, Vector3 } from 'three';
import { fbm, ridged } from '../core/noise';
import { smoothstep, lerp } from '../core/math';

/** River centreline control points [x, z]. Near the camera first, winding far into the valley. */
const RIVER_CTRL: ReadonlyArray<readonly [number, number]> = [
  [15, 70], [10.5, 38], [5.5, 14], [2.4, -4], [-0.6, -28], [-4.2, -60],
  [-8.6, -104], [-12.4, -152], [-17.5, -212], [-26, -276], [-40, -340],
];

const SAMPLES = 240;
const curve = new CatmullRomCurve3(RIVER_CTRL.map(([x, z]) => new Vector3(x, 0, z)), false, 'centripetal');
const spaced = curve.getSpacedPoints(SAMPLES);
const PX = new Float64Array(SAMPLES + 1);
const PZ = new Float64Array(SAMPLES + 1);
for (let i = 0; i <= SAMPLES; i++) {
  PX[i] = spaced[i].x;
  PZ[i] = spaced[i].z;
}

export const RIVER_SAMPLES = SAMPLES;

/** Channel width: broad in the foreground, narrowing toward the far ranges. */
export function riverWidth(s: number): number {
  return lerp(10.5, 3.4, smoothstep(0, 0.9, s));
}

export interface RiverSample {
  dist: number;
  s: number;
  halfWidth: number;
}

export function sampleRiver(x: number, z: number): RiverSample {
  let best = Infinity;
  let bestI = 0;
  let bestT = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const ax = PX[i], az = PZ[i];
    const dx = PX[i + 1] - ax, dz = PZ[i + 1] - az;
    const len2 = dx * dx + dz * dz || 1e-9;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    const d2 = ex * ex + ez * ez;
    if (d2 < best) {
      best = d2;
      bestI = i;
      bestT = t;
    }
  }
  const s = (bestI + bestT) / SAMPLES;
  return { dist: Math.sqrt(best), s, halfWidth: riverWidth(s) * 0.5 };
}

/** Centre and unit normal of the river at normalised position s (0 = near, 1 = far). */
export function riverFrame(s: number): { x: number; z: number; nx: number; nz: number; halfWidth: number } {
  const f = Math.min(SAMPLES - 1, Math.max(0, Math.round(s * SAMPLES)));
  const a = Math.max(0, f - 1), b = Math.min(SAMPLES, f + 1);
  const tx = PX[b] - PX[a], tz = PZ[b] - PZ[a];
  const len = Math.hypot(tx, tz) || 1;
  return { x: PX[f], z: PZ[f], nx: -tz / len, nz: tx / len, halfWidth: riverWidth(f / SAMPLES) * 0.5 };
}

export function riverPointAt(i: number): { x: number; z: number } {
  return { x: PX[i], z: PZ[i] };
}

/** Footpath from the foreground to the tree's base. */
const PATH_CTRL: ReadonlyArray<readonly [number, number]> = [[-2.2, 62], [-4.2, 36], [-6.8, 18], [-9.4, 5], [-12.2, -3]];

export function pathDistance(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < PATH_CTRL.length - 1; i++) {
    const [ax, az] = PATH_CTRL[i];
    const [bx, bz] = PATH_CTRL[i + 1];
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    best = Math.min(best, Math.hypot(ex, ez));
  }
  return best;
}

export const TREE_X = -13.6;
export const TREE_Z = -9.5;
/** The Hollow Tree is scaled so its crown fits the hero frame (see camera-rig.ts). */
export const TREE_SCALE = 0.58;
export const WATER_Y = -0.35;

export interface GroundSample {
  h: number;
  dist: number;
  halfWidth: number;
  path: number;
}

/** Terrain height plus the river and path distances the colouring needs. */
export function sampleGround(x: number, z: number): GroundSample {
  const river = sampleRiver(x, z);
  const path = pathDistance(x, z);
  const hillMask = smoothstep(river.halfWidth + 8, river.halfWidth + 46, river.dist);
  const undulate = (fbm(x * 0.04, z * 0.04, 0.7, 3, 5) - 0.5) * 1.8;
  const hills = hillMask * (fbm(x * 0.021 + 4.1, z * 0.021 - 2.3, 1.3, 4, 9) * 7.5 + ridged(x * 0.034, z * 0.034, 0.5, 3, 4) * 1.8);
  const farRise = smoothstep(-70, -170, z) * 8.0;
  let h = 1.0 + undulate + hills + farRise;
  const carve = smoothstep(river.halfWidth + 1.6, river.halfWidth - 0.3, river.dist);
  h += (-1.35 - h) * carve;
  h += (0.5 - h) * 0.85 * smoothstep(2.6, 0.6, path);
  return { h, dist: river.dist, halfWidth: river.halfWidth, path };
}
