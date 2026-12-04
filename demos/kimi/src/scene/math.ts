import * as THREE from 'three';

export const TAU = Math.PI * 2;
export const clamp = (value: number, min = 0, max = 1): number => Math.min(max, Math.max(min, value));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export function smoothstep(min: number, max: number, value: number): number {
  const x = clamp((value - min) / (max - min));
  return x * x * (3 - 2 * x);
}
export const wrapHour = (hour: number): number => ((hour % 24) + 24) % 24;

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return value - Math.floor(value);
}

export function noise2(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  return lerp(
    lerp(hash2(ix, iy), hash2(ix + 1, iy), ux),
    lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), ux),
    uy,
  ) * 2 - 1;
}

export function fbm2(x: number, y: number, octaves = 4): number {
  let value = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let i = 0; i < octaves; i += 1) {
    value += noise2(x * frequency, y * frequency) * amplitude;
    frequency *= 2.03;
    amplitude *= 0.5;
  }
  return value;
}

export function riverCenter(z: number): number {
  return 2.4 + Math.sin((z + 9) * 0.067) * 4.1 + Math.sin(z * 0.137) * 1.15;
}

export function riverHalfWidth(z: number): number {
  return 1.55 + smoothstep(-62, 32, z) * 2.85;
}

export function terrainHeight(x: number, z: number): number {
  const distance = Math.abs(x - riverCenter(z));
  const bank = riverHalfWidth(z);
  const broad = fbm2(x * 0.035 + 7.2, z * 0.035 - 3.8, 4) * 2.1;
  const detail = fbm2(x * 0.16, z * 0.16, 3) * 0.32;
  const riverCut = 1 - smoothstep(bank * 0.7, bank + 2.6, distance);
  const sideRise = smoothstep(12, 52, Math.abs(x)) * 5.5;
  return broad + detail + sideRise - riverCut * 2.1 - 0.15;
}

export function colorFromHex(hex: string): THREE.Color {
  return new THREE.Color(hex);
}
