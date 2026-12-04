import {
  BufferAttribute,
  BufferGeometry,
  Color,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial
} from 'three';
import { fbm1, fbm2, noise1, noise2, smoothstep } from '../core/noise';

interface RangeSpec {
  z: number;
  height: number;
  width: number;
  seed: number;
  low: string;
  high: string;
  snow: string;
  snowAmount: number;
  depth: number;
}

const specs: RangeSpec[] = [
  { z: -58, height: 16, width: 520, seed: 1.7, low: '#26372d', high: '#475a46', snow: '#c9c8b0', snowAmount: 0.0, depth: 7.5 },
  { z: -89, height: 25, width: 600, seed: 8.1, low: '#2f4338', high: '#566753', snow: '#d3cfb7', snowAmount: 0.16, depth: 9.0 },
  { z: -127, height: 38, width: 680, seed: 15.3, low: '#3a5049', high: '#6c7a68', snow: '#ddd6bd', snowAmount: 0.52, depth: 10.5 },
  { z: -174, height: 53, width: 780, seed: 23.9, low: '#485c57', high: '#7f8a7c', snow: '#e6dfc7', snowAmount: 0.8, depth: 12.0 },
  { z: -232, height: 70, width: 900, seed: 31.4, low: '#566a67', high: '#929d90', snow: '#ede7d2', snowAmount: 1.0, depth: 14.0 }
];

const low = new Color();
const high = new Color();
const snow = new Color();
const vertex = new Color();

function ridgeHeight(x: number, spec: RangeSpec): number {
  const broad = fbm1(x * 0.0058 + spec.seed * 9.1, 4);
  const detail = fbm1(x * 0.021 + spec.seed * 3.7, 4);
  const sharp = fbm1(x * 0.057 + spec.seed * 1.3, 3);
  let h = spec.height * (0.2 + broad * 0.5 + detail * 0.25 + sharp * 0.08);
  h += (noise1(x * 0.11 + spec.seed * 7.0) - 0.5) * spec.height * 0.05;

  // the valley opens in the middle; peaks stand at the shoulders
  const notch = 1 - 0.34 * Math.exp(-Math.pow((x + 12) / 120, 2));
  h *= notch;

  const peaks = [
    { x: -0.31, w: 0.055, a: 0.3 },
    { x: 0.08, w: 0.085, a: 0.18 },
    { x: 0.29, w: 0.06, a: 0.36 },
    { x: 0.46, w: 0.035, a: 0.24 }
  ];
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i];
    const px = p.x * spec.width + Math.sin(spec.seed + i * 2.1) * 22;
    const d = (x - px) / (p.w * spec.width);
    h += spec.height * p.a * Math.exp(-d * d) * (0.55 + 0.45 * noise1(spec.seed + i));
  }

  return Math.max(3.5, h);
}

function buildRange(spec: RangeSpec): BufferGeometry {
  const segX = 240;
  const segY = 16;
  const vertexCount = (segX + 1) * (segY + 1);
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  let vi = 0;
  for (let iy = 0; iy <= segY; iy++) {
    const vy = iy / segY;
    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const x = (vx - 0.5) * spec.width;
      const top = ridgeHeight(x, spec);
      const y = -14 + (top + 14) * Math.pow(vy, 0.9);
      const fold = (fbm2(x * 0.013 + spec.seed, vy * 2.4 + spec.seed * 2.0, 4) - 0.5) * spec.depth * (0.45 + vy * 0.7);
      const backFold = (noise2(x * 0.031 + spec.seed * 5.0, vy * 4.8 + 1.0) - 0.5) * spec.depth * 0.7;
      const spur = (fbm2(x * 0.062 + spec.seed * 2.0, vy * 6.5, 2) - 0.5) * spec.depth * 0.35 * vy;
      const z = spec.z + fold + backFold + spur;

      positions[vi * 3] = x;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = z;

      const n = fbm2(x * 0.024 + spec.seed * 3.0, y * 0.046 + 7.0, 4);
      const n2 = noise2(x * 0.14 + spec.seed, y * 0.16);
      const strata = fbm2(x * 0.018 + spec.seed * 1.7, y * 0.11, 3);
      const heightN = smoothstep(0.1, 0.95, (y + 8) / (top + 10));
      low.set(spec.low);
      high.set(spec.high);
      snow.set(spec.snow);
      vertex.copy(low).lerp(high, heightN * (0.62 + 0.38 * n));
      vertex.multiplyScalar(0.84 + 0.28 * n2);

      const snowLine = top * (0.5 - spec.snowAmount * 0.18);
      const snowMask = spec.snowAmount * smoothstep(snowLine, snowLine + 5 + top * 0.11, y + (n - 0.5) * 6);
      vertex.lerp(snow, snowMask * 0.9);

      // bare rock and vertical erosion near the ridgelines
      const rock = smoothstep(0.68, 0.99, heightN) * (1 - snowMask) * 0.42;
      vertex.lerp(snow, rock * 0.26);
      vertex.multiplyScalar(0.9 + 0.16 * strata);
      vertex.lerp(snow, smoothstep(0.9, 1.0, heightN) * spec.snowAmount * 0.18);

      colors[vi * 3] = vertex.r;
      colors[vi * 3 + 1] = vertex.g;
      colors[vi * 3 + 2] = vertex.b;
      vi++;
    }
  }

  for (let iy = 0; iy < segY; iy++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iy * (segX + 1) + ix;
      const b = a + 1;
      const c = a + segX + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export interface MountainBuild {
  group: Group;
  triangles: number;
}

export function buildMountains(): MountainBuild {
  const group = new Group();
  let triangles = 0;
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const geometry = buildRange(spec);
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.97,
      metalness: 0,
      side: FrontSide,
      dithering: true,
      flatShading: false
    });
    const mesh = new Mesh(geometry, material);
    mesh.name = 'mountain-' + (i + 1);
    mesh.renderOrder = -1;
    group.add(mesh);
    triangles += 240 * 16 * 2;
  }
  return { group, triangles };
}
