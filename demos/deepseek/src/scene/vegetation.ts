import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  Euler,
  DoubleSide
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2, mulberry32, noise2, smoothstep } from '../core/noise';
import { pathDistance, riverInfo, riverSamples, terrainHeight, TREE_POSITION } from '../core/landscape';
import type { Palette } from '../core/palette';

function buildGrassGeometry(blades: number, height: number, width: number): BufferGeometry {
  const rng = mulberry32(0x7a11 + blades * 13);
  const positions: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rng() * 0.9;
    const bx = Math.cos(a) * rng() * 0.16;
    const bz = Math.sin(a) * rng() * 0.16;
    const h = height * (0.7 + rng() * 0.45);
    const lean = 0.12 + rng() * 0.22;
    const dx = Math.cos(a + 1.57) * width;
    const dz = Math.sin(a + 1.57) * width;
    const base = positions.length / 3;
    positions.push(
      bx - dx, 0, bz - dz,
      bx + dx, 0, bz + dz,
      bx + Math.cos(a) * lean - dx * 0.25, h, bz + Math.sin(a) * lean - dz * 0.25,
      bx + Math.cos(a) * lean + dx * 0.25, h * 0.97, bz + Math.sin(a) * lean + dz * 0.25
    );
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addSway(material: MeshStandardMaterial, timeUniform: { value: number }, strength: number): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uSwayTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float swayPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.43;
        float hN = clamp(position.y, 0.0, 1.4);
        float sway = sin(uSwayTime * 1.24 + swayPhase) * 0.09 + sin(uSwayTime * 2.55 + swayPhase * 1.7) * 0.025;
        transformed.x += sway * hN * hN * ${strength.toFixed(2)};
        transformed.z += sway * 0.55 * hN * hN * ${strength.toFixed(2)};`
      );
  };
  material.customProgramCacheKey = () => 'vesper-grass-' + strength.toFixed(2);
}

function makeRockGeometry(seed: number, size: number): BufferGeometry {
  const geometry = new IcosahedronGeometry(size, 1);
  const rng = mulberry32(seed);
  const pos = geometry.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const c = new Color();
  const base = new Color('#7c7d6d');
  const light = new Color('#9c9985');
  const dark = new Color('#51544b');
  const moss = new Color('#68734b');
  const wet = new Color('#4d534e');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / size;
    const ny = y / size;
    const nz = z / size;
    const bump = 1 + (fbm2(nx * 2.1 + seed, nz * 2.1 - y, 3) - 0.5) * 0.42;
    pos.setXYZ(i, x * bump * (1 + (rng() - 0.5) * 0.12), y * bump * 0.72, z * bump * (1 + (rng() - 0.5) * 0.12));
    const n = noise2(x * 2.1 + seed, z * 2.1);
    c.copy(base).lerp(light, smoothstep(0.35, 0.8, n));
    c.lerp(dark, smoothstep(0.6, 0.95, 1 - n) * 0.35);
    const mossF = smoothstep(0.15, 0.85, ny) * smoothstep(0.35, 0.72, noise2(x * 1.4, z * 1.4 + seed));
    c.lerp(moss, mossF * 0.58);
    const wetF = 1.0 - smoothstep(-0.8, 0.05, ny);
    c.lerp(wet, wetF * 0.32);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export interface VegetationBuild {
  group: Group;
  grass: InstancedMesh;
  ferns: InstancedMesh;
  flowers: InstancedMesh;
  smallRocks: InstancedMesh;
  grassMaterial: MeshStandardMaterial;
  fernMaterial: MeshStandardMaterial;
  timeUniform: { value: number };
  triangles: number;
}

export function buildVegetation(): VegetationBuild {
  const rng = mulberry32(0x51a7e);
  const group = new Group();
  const timeUniform = { value: 0 };

  // —— grass —————————————————————————————————————————————————————
  const grassGeometry = buildGrassGeometry(7, 1.0, 0.045);
  const grassMaterial = new MeshStandardMaterial({
    roughness: 1,
    metalness: 0,
    side: DoubleSide
  });
  addSway(grassMaterial, timeUniform, 1);
  const GRASS_COUNT = 2900;
  const grass = new InstancedMesh(grassGeometry, grassMaterial, GRASS_COUNT);
  grass.receiveShadow = true;
  grass.name = 'grass';
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const p = new Vector3();
  const s = new Vector3();
  const grassColors = ['#7c8b5d', '#899666', '#6d7e50', '#98a074', '#5f7246', '#a09268'].map(
    (hex) => new Color(hex)
  );
  let placed = 0;
  let guard = 0;
  while (placed < GRASS_COUNT && guard++ < GRASS_COUNT * 8) {
    const z = 46 - Math.pow(rng(), 0.72) * 104;
    const x = -46 + rng() * 94;
    const info = riverInfo(x, z);
    if (info.distance < info.width * 0.5 + 0.6) continue;
    if (pathDistance(x, z) < 0.8) continue;
    if (Math.hypot(x - TREE_POSITION.x, z - TREE_POSITION.z) < 1.2) continue;
    const h = terrainHeight(x, z);
    p.set(x, h - 0.03, z);
    e.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.06);
    q.setFromEuler(e);
    const size = 0.48 + rng() * 0.58;
    s.set(size * (0.9 + rng() * 0.3), size, size * (0.9 + rng() * 0.3));
    m.compose(p, q, s);
    grass.setMatrixAt(placed, m);
    const col = grassColors[Math.floor(rng() * grassColors.length)].clone();
    col.offsetHSL((rng() - 0.5) * 0.02, (rng() - 0.5) * 0.08, (rng() - 0.5) * 0.08);
    grass.setColorAt(placed, col);
    placed++;
  }
  grass.count = placed;
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  group.add(grass);

  // —— ferns —————————————————————————————————————————————————————
  const fernGeometry = buildGrassGeometry(11, 1.35, 0.07);
  const fernMaterial = new MeshStandardMaterial({
    color: '#6f7d51',
    roughness: 1,
    metalness: 0,
    side: DoubleSide
  });
  addSway(fernMaterial, timeUniform, 0.72);
  const ferns = new InstancedMesh(fernGeometry, fernMaterial, 170);
  ferns.receiveShadow = true;
  ferns.name = 'ferns';
  let fernPlaced = 0;
  let fernGuard = 0;
  while (fernPlaced < 170 && fernGuard++ < 3000) {
    const z = 42 - rng() * 70;
    const x = -50 + rng() * 105;
    const info = riverInfo(x, z);
    if (info.distance < info.width * 0.5 + 1.4) continue;
    if (Math.hypot(x - TREE_POSITION.x, z - TREE_POSITION.z) < 2.5) continue;
    const h = terrainHeight(x, z);
    p.set(x, h - 0.05, z);
    e.set(0, rng() * Math.PI * 2, 0);
    q.setFromEuler(e);
    const size = 0.8 + rng() * 0.7;
    s.set(size, size, size);
    m.compose(p, q, s);
    ferns.setMatrixAt(fernPlaced, m);
    fernPlaced++;
  }
  ferns.count = fernPlaced;
  ferns.instanceMatrix.needsUpdate = true;
  group.add(ferns);

  // —— reeds along the Loom ————————————————————————————————————
  const reedGeometry = buildGrassGeometry(6, 2.15, 0.028);
  const reedMaterial = new MeshStandardMaterial({
    color: '#7a8057',
    roughness: 1,
    metalness: 0,
    side: DoubleSide
  });
  addSway(reedMaterial, timeUniform, 0.5);
  const reeds = new InstancedMesh(reedGeometry, reedMaterial, 240);
  reeds.receiveShadow = true;
  reeds.name = 'river-reeds';
  let reedPlaced = 0;
  for (let i = 0; i < 240; i++) {
    const idx = 3 + Math.floor(rng() * (riverSamples.length * 0.62));
    const sample = riverSamples[idx];
    const next = riverSamples[Math.min(riverSamples.length - 1, idx + 1)];
    const tx = next.x - sample.x;
    const tz = next.z - sample.z;
    const len = Math.max(0.001, Math.hypot(tx, tz));
    const nx = tz / len;
    const nz = -tx / len;
    const side = rng() < 0.5 ? -1 : 1;
    const offset = sample.width * 0.5 + 1.1 + rng() * 1.7;
    const x = sample.x + nx * offset * side;
    const z = sample.z + nz * offset * side;
    const ground = terrainHeight(x, z);
    p.set(x, Math.max(ground, 0.08), z);
    e.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.07);
    q.setFromEuler(e);
    const sc = 0.62 + rng() * 0.7;
    s.set(sc * 0.8, sc, sc * 0.8);
    m.compose(p, q, s);
    reeds.setMatrixAt(reedPlaced, m);
    const col = new Color().setHSL(0.17 + rng() * 0.04, 0.22 + rng() * 0.12, 0.38 + rng() * 0.12);
    reeds.setColorAt(reedPlaced, col);
    reedPlaced++;
  }
  reeds.count = reedPlaced;
  reeds.instanceMatrix.needsUpdate = true;
  if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
  group.add(reeds);

  // —— flowers ——————————————————————————————————————————————————
  const flowerGeometry = new IcosahedronGeometry(0.045, 0);
  const flowerMaterial = new MeshStandardMaterial({
    color: '#f2e8c9',
    emissive: new Color('#6b5c35'),
    emissiveIntensity: 0.25,
    roughness: 0.8
  });
  const flowers = new InstancedMesh(flowerGeometry, flowerMaterial, 150);
  flowers.name = 'flowers';
  let flowerPlaced = 0;
  let flowerGuard = 0;
  while (flowerPlaced < 150 && flowerGuard++ < 3000) {
    const z = 44 - rng() * 60;
    const x = -40 + rng() * 85;
    const info = riverInfo(x, z);
    if (info.distance < info.width * 0.5 + 1.0) continue;
    if (pathDistance(x, z) < 0.5) continue;
    const h = terrainHeight(x, z);
    p.set(x, h + 0.25 + rng() * 0.25, z);
    e.set(0, rng() * Math.PI * 2, 0);
    q.setFromEuler(e);
    const size = 0.7 + rng() * 1.2;
    s.set(size, size * 0.8, size);
    m.compose(p, q, s);
    flowers.setMatrixAt(flowerPlaced, m);
    const col = new Color().setHSL(0.11 + rng() * 0.035, 0.28, 0.78 + rng() * 0.1);
    flowers.setColorAt(flowerPlaced, col);
    flowerPlaced++;
  }
  flowers.count = flowerPlaced;
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
  group.add(flowers);

  // —— hero rocks ——————————————————————————————————————————————
  const rockSpecs = [
    { x: 7.1, z: 27.0, size: 1.25, seed: 1.3, rot: 0.7 },
    { x: 8.4, z: 22.5, size: 0.78, seed: 2.9, rot: 1.8 },
    { x: 1.9, z: 17.4, size: 1.05, seed: 4.1, rot: 2.6 },
    { x: -3.6, z: 10.1, size: 0.9, seed: 5.6, rot: 0.3 },
    { x: 6.3, z: 6.4, size: 1.38, seed: 7.2, rot: 1.1 },
    { x: -12.9, z: 20.7, size: 0.72, seed: 8.8, rot: 2.0 },
    { x: 11.2, z: 12.8, size: 0.62, seed: 10.4, rot: 0.9 },
    { x: -6.0, z: -6.0, size: 1.0, seed: 12.0, rot: 2.5 }
  ];
  const rockGeometries: BufferGeometry[] = [];
  for (const spec of rockSpecs) {
    let info = riverInfo(spec.x, spec.z);
    let x = spec.x;
    let z = spec.z;
    if (info.distance < info.width * 0.5 + 0.2) {
      const dx = (spec.x - info.x) / Math.max(0.1, info.distance);
      const dz = (spec.z - info.z) / Math.max(0.1, info.distance);
      x = info.x + dx * (info.width * 0.5 + 0.9);
      z = info.z + dz * (info.width * 0.5 + 0.9);
      info = riverInfo(x, z);
    }
    const geometry = makeRockGeometry(spec.seed, spec.size);
    geometry.rotateY(spec.rot);
    const y = terrainHeight(x, z) + spec.size * 0.18;
    geometry.translate(x, y, z);
    rockGeometries.push(geometry);
  }
  const mergedRocks = mergeGeometries(rockGeometries, false);
  for (const g of rockGeometries) g.dispose();
  if (!mergedRocks) throw new Error('Rock merge failed');
  const rockMaterial = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
    flatShading: true
  });
  const rockMesh = new Mesh(mergedRocks, rockMaterial);
  rockMesh.castShadow = true;
  rockMesh.receiveShadow = true;
  rockMesh.name = 'river-rocks';
  group.add(rockMesh);

  // —— small stones —————————————————————————————————————————————
  const smallGeo = new IcosahedronGeometry(0.32, 0);
  const smallMat = new MeshStandardMaterial({ color: '#868477', roughness: 0.94, flatShading: true });
  const smallRocks = new InstancedMesh(smallGeo, smallMat, 90);
  smallRocks.name = 'scattered-stones';
  smallRocks.receiveShadow = true;
  let stonePlaced = 0;
  let stoneGuard = 0;
  while (stonePlaced < 90 && stoneGuard++ < 1200) {
    const z = 40 - rng() * 60;
    const x = -30 + rng() * 60;
    const info = riverInfo(x, z);
    if (info.distance < info.width * 0.5 + 0.3) continue;
    const h = terrainHeight(x, z);
    p.set(x, h + 0.05, z);
    e.set(rng() * 0.7, rng() * Math.PI * 2, rng() * 0.5);
    q.setFromEuler(e);
    const sc = 0.35 + rng() * 1.0;
    s.set(sc * (0.8 + rng() * 0.6), sc * 0.55, sc);
    m.compose(p, q, s);
    smallRocks.setMatrixAt(stonePlaced, m);
    const shade = 0.6 + rng() * 0.3;
    smallRocks.setColorAt(stonePlaced, new Color(shade * 0.55, shade * 0.54, shade * 0.47));
    stonePlaced++;
  }
  smallRocks.count = stonePlaced;
  smallRocks.instanceMatrix.needsUpdate = true;
  if (smallRocks.instanceColor) smallRocks.instanceColor.needsUpdate = true;
  group.add(smallRocks);

  // —— fallen branches ———————————————————————————————————————
  const logGeometries: BufferGeometry[] = [];
  const logSpecs = [
    { x: -16.2, z: 15.2, len: 4.6, r: 0.18, rot: 0.45, tilt: 0.02 },
    { x: 4.0, z: 23.0, len: 3.2, r: 0.13, rot: 1.3, tilt: -0.03 }
  ];
  for (const spec of logSpecs) {
    const g = new CylinderGeometry(spec.r * 0.7, spec.r, spec.len, 6, 1, true);
    g.rotateZ(Math.PI / 2);
    g.rotateY(spec.rot);
    g.rotateX(spec.tilt);
    g.translate(spec.x, terrainHeight(spec.x, spec.z) + spec.r * 0.7, spec.z);
    logGeometries.push(g);
  }
  const mergedLogs = mergeGeometries(logGeometries, false);
  for (const g of logGeometries) g.dispose();
  if (mergedLogs) {
    const logMesh = new Mesh(
      mergedLogs,
      new MeshStandardMaterial({ color: '#564231', roughness: 0.96 })
    );
    logMesh.castShadow = true;
    logMesh.receiveShadow = true;
    logMesh.name = 'fallen-branches';
    group.add(logMesh);
  }

  const triangles =
    grass.count * 14 + ferns.count * 22 + reedPlaced * 12 + flowers.count * 20 + 8 * 80 + 90 * 20;

  return {
    group,
    grass,
    ferns,
    flowers,
    smallRocks,
    grassMaterial,
    fernMaterial,
    timeUniform,
    triangles
  };
}

export function paintVegetation(build: VegetationBuild, palette: Palette): void {
  build.grassMaterial.color.copy(palette.grassTint);
  build.fernMaterial.color.set('#6f7d51').multiply(palette.grassTint);
}
