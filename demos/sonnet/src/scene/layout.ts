import { clamp, fbm2, smoothstep } from './util';

/** World layout. The camera looks down -Z; the river leaves the foreground and bends toward the far right. */
export const WORLD = {
  nearZ: 110,
  farZ: -108,
  halfWidth: 130,
  riverStartZ: 110,
  riverEndZ: -104,
} as const;

/** Centre-line X of the Loom at depth z. */
export function riverX(z: number): number {
  const s = clamp((46 - z) / 150, 0, 1);
  const swing = Math.sin(s * 9.2 + 0.6) * 5.5 * Math.sin(Math.min(s * 1.25, 1) * Math.PI) * (1 - s * 0.35);
  return 6 + 24 * Math.pow(s, 1.55) + swing;
}
/** Half-width of the water at depth z (wide in front, narrowing into the distance). */
export function riverHalfWidth(z: number): number {
  const s = clamp((46 - z) / 150, 0, 1);
  return 9.5 * Math.pow(1 - s, 1.25) + 1.8;
}

/** Path from the viewer to the Hollow Tree. */
export function pathX(z: number): number {
  const t = clamp((40 - z) / 46, 0, 1);
  return -1.2 - 8.6 * smoothstep(0, 1, t) + Math.sin(t * 5.5) * 1.6;
}

export const TREE_POS = { x: -13.5, z: -9 } as const;

/** Terrain height; the bank profile crosses y=0 near 1.1 * halfWidth so the water ribbon tucks under the shore. */
export function terrainHeight(x: number, z: number): number {
  const cx = riverX(z);
  const w = riverHalfWidth(z);
  const d = Math.abs(x - cx);
  const bank = -1.15 + 1.4 * smoothstep(w * 0.5, w * 1.35, d);
  const far = smoothstep(-52, -106, z);
  const roll = fbm2(x * 0.045, z * 0.05, 4) * 3.4 + fbm2(x * 0.16 + 4, z * 0.16, 3) * 0.55;
  const bankMask = smoothstep(w * 1.05, w * 2.6, d);
  const leftRise = smoothstep(-8, -75, x) * 4.2 * smoothstep(34, -10, z);
  const rightRise = smoothstep(cx + 14, cx + 70, x) * 5.5;
  const foot = far * (7 + fbm2(x * 0.03, z * 0.03, 3) * 10) * smoothstep(w * 1.5, w * 5, d + far * 6);
  let h = bank + (roll * bankMask + 0.35) * smoothstep(w * 0.9, w * 1.5, d) + leftRise + rightRise + foot;
  // the clearing under the tree and the path are gently flattened
  const dx = x - TREE_POS.x;
  const dz = z - TREE_POS.z;
  const clearing = 1 - smoothstep(6, 17, Math.hypot(dx * 0.9, dz * 1.1));
  h = h + (0.55 - h) * clearing * 0.7;
  return h;
}

export function pathAmount(x: number, z: number): number {
  const d = Math.abs(x - pathX(z));
  const along = smoothstep(46, 30, z) * smoothstep(-22, -4, z);
  return (1 - smoothstep(0.9, 2.6, d)) * along;
}

/** Depth-ordered rocks standing in the river: x, z, radius. Shared with the water shader for foam rings. */
export const RIVER_ROCKS: ReadonlyArray<readonly [number, number, number]> = [
  [riverX(30) - 2.5, 30, 1.5],
  [riverX(22) + 3.4, 22, 1.1],
  [riverX(11) - 1.2, 11, 1.7],
  [riverX(-6) + 1.5, -6, 1.0],
  [riverX(-20) - 0.8, -20, 0.8],
  [riverX(-38) + 0.6, -38, 0.6],
];
