import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshStandardMaterial
} from 'three';
import { fbm2, noise2, smoothstep } from '../core/noise';
import { pathDistance, riverInfo, terrainHeight, TREE_POSITION } from '../core/landscape';

const moss = new Color('#3e5236');
const lichen = new Color('#5f7149');
const sage = new Color('#78896a');
const dry = new Color('#948a63');
const pathTint = new Color('#9b8a68');
const stone = new Color('#7b7869');
const wet = new Color('#454b44');
const c = new Color();

export interface TerrainBuild {
  mesh: Mesh;
  triangles: number;
}

export function buildTerrain(): TerrainBuild {
  const width = 340;
  const depth = 358;
  const segX = 190;
  const segZ = 196;
  const zStart = 50;
  const zEnd = zStart - depth;

  const vertexCount = (segX + 1) * (segZ + 1);
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  const indices: number[] = [];

  let vi = 0;
  for (let iz = 0; iz <= segZ; iz++) {
    const vz = iz / segZ;
    const z = zStart + (zEnd - zStart) * vz;
    for (let ix = 0; ix <= segX; ix++) {
      const vx = ix / segX;
      const x = -width / 2 + width * vx;
      const h = terrainHeight(x, z);

      positions[vi * 3] = x;
      positions[vi * 3 + 1] = h;
      positions[vi * 3 + 2] = z;

      const n1 = fbm2(x * 0.12 + 2.0, z * 0.12 - 4.0, 3);
      const n2 = fbm2(x * 0.48 - 7.0, z * 0.48 + 1.0, 2);
      const n3 = fbm2(x * 0.038 + 11.0, z * 0.038, 3);

      c.copy(moss).lerp(lichen, smoothstep(0.3, 0.72, n1));
      c.lerp(sage, smoothstep(0.55, 0.86, n2) * 0.5);
      c.lerp(dry, smoothstep(0.54, 0.82, n3) * 0.32);

      const info = riverInfo(x, z);
      const bank = 1 - smoothstep(info.width * 0.5, info.width + 2.4, info.distance);
      c.lerp(stone, bank * 0.72);
      c.lerp(wet, bank * bank * 0.28);

      const pd = pathDistance(x, z);
      const path = 1 - smoothstep(0.35, 2.1, pd);
      c.lerp(pathTint, path * 0.82);

      const clearing = 1 - smoothstep(3.2, 10.5, Math.hypot(x - TREE_POSITION.x, z - TREE_POSITION.z));
      c.lerp(dry, clearing * 0.24);

      // height-dependent darkening keeps the valley floor from reading as a flat sheet
      const shade = 0.86 + 0.22 * n2 + 0.08 * noise2(x * 0.9, z * 0.9) - Math.max(0, h) * 0.012;
      colors[vi * 3] = c.r * shade;
      colors[vi * 3 + 1] = c.g * shade;
      colors[vi * 3 + 2] = c.b * shade;

      vi++;
    }
  }

  for (let iz = 0; iz < segZ; iz++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = iz * (segX + 1) + ix;
      const b = a + 1;
      const d = a + segX + 1;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.98,
    metalness: 0,
    dithering: true
  });

  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.name = 'valley-floor';

  return { mesh, triangles: segX * segZ * 2 };
}
