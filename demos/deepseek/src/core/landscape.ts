import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3 } from 'three';
import { fbm2, noise2, smoothstep } from '../core/noise';

export interface RiverSample {
  x: number;
  z: number;
  width: number;
  t: number;
}

export interface RiverInfo {
  distance: number;
  width: number;
  t: number;
  x: number;
  z: number;
}

const controlPoints = [
  new Vector3(3.2, 0, 52),
  new Vector3(2.7, 0, 40),
  new Vector3(3.9, 0, 28),
  new Vector3(2.1, 0, 17),
  new Vector3(-0.4, 0, 6),
  new Vector3(-3.4, 0, -5),
  new Vector3(-5.2, 0, -17),
  new Vector3(-4.3, 0, -29),
  new Vector3(-8.7, 0, -43),
  new Vector3(-14.5, 0, -58),
  new Vector3(-16.4, 0, -75),
  new Vector3(-24.5, 0, -94),
  new Vector3(-34.0, 0, -118)
];

export const riverCurve = new CatmullRomCurve3(controlPoints, false, 'catmullrom', 0.5);

export function riverWidth(t: number): number {
  return 3.55 * Math.pow(1 - t, 0.6) + 1.0;
}

const SAMPLE_COUNT = 260;
export const riverSamples: RiverSample[] = [];

for (let i = 0; i <= SAMPLE_COUNT; i++) {
  const t = i / SAMPLE_COUNT;
  const p = riverCurve.getPointAt(t);
  const width = riverWidth(t);
  riverSamples.push({ x: p.x, z: p.z, width, t });
}

const scratchRiverInfo: RiverInfo = { distance: 0, width: 0, t: 0, x: 0, z: 0 };

/** Squared-distance search against the sampled spline. Called at build time only. */
export function riverInfo(x: number, z: number): RiverInfo {
  let best = Infinity;
  let bestIndex = 0;
  for (let i = 0; i < riverSamples.length; i++) {
    const s = riverSamples[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const d = dx * dx + dz * dz;
    if (d < best) {
      best = d;
      bestIndex = i;
    }
  }
  const s = riverSamples[bestIndex];
  scratchRiverInfo.distance = Math.sqrt(best);
  scratchRiverInfo.width = s.width;
  scratchRiverInfo.t = s.t;
  scratchRiverInfo.x = s.x;
  scratchRiverInfo.z = s.z;
  return scratchRiverInfo;
}

function segmentDistance(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const wx = px - ax;
  const wz = pz - az;
  const len = vx * vx + vz * vz;
  const t = len > 0.0001 ? Math.max(0, Math.min(1, (wx * vx + wz * vz) / len)) : 0;
  const dx = px - (ax + vx * t);
  const dz = pz - (az + vz * t);
  return Math.sqrt(dx * dx + dz * dz);
}

const pathPoints = [
  [4.5, 46], [2.8, 36], [0.5, 28], [-2.0, 20], [-4.5, 12], [-6.4, 6]
];

export function pathDistance(x: number, z: number): number {
  let best = Infinity;
  for (let i = 0; i < pathPoints.length - 1; i++) {
    const a = pathPoints[i];
    const b = pathPoints[i + 1];
    const d = segmentDistance(x, z, a[0], a[1], b[0], b[1]);
    if (d < best) best = d;
  }
  return best;
}

export const TREE_POSITION = new Vector3(-7.6, 0, 4.8);

/** Analytic valley floor. Kept in one place so props, trees and grass all agree. */
export function terrainHeight(x: number, z: number): number {
  const broad = fbm2(x * 0.026 + 4.2, z * 0.026 - 2.7, 4) * 2.3;
  const fine = fbm2(x * 0.1 - 8.0, z * 0.1 + 3.1, 3) * 0.48;
  const side = smoothstep(24, 92, Math.abs(x + 6)) * (2.6 + fbm2(x * 0.04, z * 0.04, 3) * 5.2);
  const back = smoothstep(-55, -155, z) * 2.4;
  let h = broad + fine + side + back - 1.25;

  // the clearing beneath the Hollow Tree settles flat, like ground worn by feet
  const clearingDist = Math.hypot(x - TREE_POSITION.x, z - TREE_POSITION.z);
  const clearing = 1 - smoothstep(3.5, 12.5, clearingDist);
  h = h + (0.22 + fine * 0.25 - h) * clearing * 0.82;

  // a faint trodden path
  const pd = pathDistance(x, z);
  const path = 1 - smoothstep(0.5, 2.4, pd);
  h = h + (-0.05 - h) * path * 0.4;

  // river channel
  const river = riverInfo(x, z);
  const bank = 1 - smoothstep(river.width * 0.55, river.width + 6.5, river.distance);
  const bed = -1.55 + 1.15 * Math.min(1, river.distance / (river.width + 1.2));
  h = h + (bed - h) * bank;

  // a low foreground rise so the river reads as a bank, not a painted stripe
  const rise = 1 - smoothstep(0, 12, Math.hypot(x - 11.5, z - 27));
  h += rise * 0.55 * (0.5 + noise2(x * 0.2, z * 0.2));

  return h;
}

export function isInRiver(x: number, z: number, margin = 0): boolean {
  const r = riverInfo(x, z);
  return r.distance < r.width * 0.5 + margin;
}

/** A gently lofted river ribbon, wide in the foreground and thinning with distance. */
export function buildRiverGeometry(segments = 220): BufferGeometry {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices: number[] = [];
  const p = new Vector3();
  const tangent = new Vector3();
  const normal = new Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    riverCurve.getPointAt(t, p);
    riverCurve.getTangentAt(t, tangent);
    normal.set(tangent.z, 0, -tangent.x).normalize();
    const width = riverWidth(t);
    const wobble = 1 + 0.07 * Math.sin(t * 19.0 + 1.2);
    const half = width * 0.5 * wobble;

    const li = i * 2;
    const ri = li + 1;
    positions[li * 3] = p.x + normal.x * half;
    positions[li * 3 + 1] = 0.3;
    positions[li * 3 + 2] = p.z + normal.z * half;
    positions[ri * 3] = p.x - normal.x * half;
    positions[ri * 3 + 1] = 0.3;
    positions[ri * 3 + 2] = p.z - normal.z * half;

    uvs[li * 2] = 0;
    uvs[li * 2 + 1] = t * 9;
    uvs[ri * 2] = 1;
    uvs[ri * 2 + 1] = t * 9;

    if (i < segments) {
      const a = li;
      const b = ri;
      const c = li + 2;
      const d = ri + 2;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
