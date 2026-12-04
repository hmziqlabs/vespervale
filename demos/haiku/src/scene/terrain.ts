import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, Matrix4, Mesh, MeshStandardMaterial,
  PlaneGeometry, Quaternion, Scene, ShaderMaterial, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smoothstep } from '../core/math';
import { fbm, vnoise } from '../core/noise';
import { makeRng } from '../core/rng';
import type { Atmosphere } from '../core/palette';
import { MIST_FRAG, MIST_VERT } from '../shaders/fx';
import { riverFrame, sampleGround } from './geography';

const GRID = { x0: -190, x1: 190, z0: -340, z1: 120, nx: 240, nz: 300 };

/** Procedural ground: river carved in, meadow undulating, colour from height, slope, water and path. */
function buildGround(): BufferGeometry {
  const w = GRID.x1 - GRID.x0;
  const d = GRID.z1 - GRID.z0;
  const geo = new PlaneGeometry(w, d, GRID.nx, GRID.nz);
  geo.rotateX(-Math.PI / 2);
  geo.translate((GRID.x0 + GRID.x1) / 2, 0, (GRID.z0 + GRID.z1) / 2);
  const pos = geo.attributes.position;
  const n = pos.count;
  const dist = new Float32Array(n);
  const path = new Float32Array(n);
  const half = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const g = sampleGround(x, z);
    pos.setY(i, g.h);
    dist[i] = g.dist;
    path[i] = g.path;
    half[i] = g.halfWidth;
  }
  geo.computeVertexNormals();
  const normal = geo.attributes.normal;

  const moss = new Color('#56693a');
  const sage = new Color('#8f9c68');
  const lichen = new Color('#a6a880');
  const gold = new Color('#c6b67d');
  const silt = new Color('#3d5140');
  const sand = new Color('#a9a07a');
  const pathCol = new Color('#cbb98c');
  const stone = new Color('#7e7a6c');
  const slate = new Color('#5b6470');
  const tmp = new Color();
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const ny = normal.getY(i);
    tmp.copy(moss).lerp(sage, smoothstep(0.35, 0.65, vnoise(x * 0.07, z * 0.07, 2, 3)));
    tmp.lerp(lichen, smoothstep(0.62, 0.8, vnoise(x * 0.19, z * 0.19, 4, 8)) * 0.6);
    tmp.lerp(gold, smoothstep(0.7, 0.85, vnoise(x * 0.11 + 5, z * 0.11, 1, 12)) * 0.5);
    const wet = 1 - smoothstep(half[i] + 0.6, half[i] + 4.5, dist[i]);
    tmp.lerp(silt, wet * 0.8);
    const bankEdge = 1 - smoothstep(0, 1.5, Math.abs(dist[i] - half[i] - 0.4));
    tmp.lerp(sand, bankEdge * 0.7);
    tmp.lerp(pathCol, (1 - smoothstep(0.9, 2.1, path[i])) * 0.85);
    tmp.lerp(stone, smoothstep(0.8, 0.55, ny) * 0.9);
    tmp.lerp(slate, smoothstep(-120, -220, z) * 0.25);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geo;
}

interface RockSpec { s: number; side: number; frac: number; scale: number }

/** Boulders along the banks and in the shallows. Each one is noise-shaped and vertex-coloured. */
function buildRocks(): BufferGeometry {
  const rng = makeRng(77);
  const specs: RockSpec[] = [
    { s: 0.03, side: -1, frac: 0.7, scale: 1.5 }, { s: 0.07, side: 1, frac: 0.5, scale: 1.0 },
    { s: 0.12, side: -1, frac: 0.95, scale: 0.9 }, { s: 0.18, side: 1, frac: 0.9, scale: 1.25 },
    { s: 0.26, side: -1, frac: 0.45, scale: 0.85 }, { s: 0.33, side: 1, frac: 1.05, scale: 1.1 },
    { s: 0.41, side: -1, frac: 0.7, scale: 0.75 }, { s: 0.52, side: 1, frac: 0.55, scale: 1.0 },
    { s: 0.04, side: -1, frac: 1.45, scale: 1.1 }, { s: 0.11, side: 1, frac: 1.3, scale: 1.5 },
    { s: 0.24, side: -1, frac: 1.35, scale: 1.2 }, { s: 0.36, side: 1, frac: 1.4, scale: 0.9 },
    { s: 0.02, side: 1, frac: 2.4, scale: 1.0 },
  ];
  const parts: BufferGeometry[] = [];
  const m = new Matrix4();
  const q = new Quaternion();
  for (const sp of specs) {
    const f = riverFrame(sp.s);
    const off = sp.side * sp.frac * f.halfWidth;
    const x = f.x + f.nx * off;
    const z = f.z + f.nz * off;
    const g = new IcosahedronGeometry(1, 2);
    g.deleteAttribute('uv');
    const p = g.attributes.position;
    const seed = rng() * 100;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const r = 1 + (fbm(v.x * 2.2 + seed, v.y * 2.2, v.z * 2.2, 3, 4) - 0.5) * 0.5;
      v.multiplyScalar(r);
      if (v.y < 0) v.y *= 0.55;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const colors = new Float32Array(p.count * 3);
    const top = new Color('#6d7a4a');
    const side = new Color('#8b8778');
    const wet = new Color('#2e3d3c');
    const tmp = new Color();
    const nrm = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const ny = nrm.getY(i);
      tmp.copy(side).lerp(top, smoothstep(0.25, 0.7, ny));
      tmp.lerp(wet, smoothstep(0.05, -0.4, ny) * 0.85);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3));
    q.setFromAxisAngle(new Vector3(0, 1, 0), rng() * Math.PI * 2);
    m.compose(new Vector3(x, -0.35 + 0.15 * sp.scale - 0.35, z), q, new Vector3(sp.scale * 1.25, sp.scale * 0.9, sp.scale));
    g.applyMatrix4(m);
    parts.push(g);
  }
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

export interface Terrain {
  readonly ground: Mesh;
  readonly rocks: Mesh;
  readonly mist: Mesh[];
  update(atmo: Atmosphere, elapsed: number): void;
}

export function createTerrain(scene: Scene): Terrain {
  const ground = new Mesh(
    buildGround(),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }),
  );
  ground.receiveShadow = true;
  scene.add(ground);

  const rocks = new Mesh(
    buildRocks(),
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 }),
  );
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);

  const mist: Mesh[] = [];
  const mistMaterials: ShaderMaterial[] = [];
  const bands = [
    { z: -54, y: 4.5, w: 280, h: 24, seed: 1.3, amt: 0.55 },
    { z: -92, y: 7, w: 320, h: 30, seed: 4.2, amt: 0.6 },
    { z: -150, y: 10, w: 380, h: 40, seed: 8.6, amt: 0.5 },
  ];
  for (const b of bands) {
    const mat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new Color() },
        uAmt: { value: b.amt },
        uSeed: { value: b.seed },
      },
      vertexShader: MIST_VERT,
      fragmentShader: MIST_FRAG,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });
    const plane = new Mesh(new PlaneGeometry(b.w, b.h), mat);
    plane.position.set(0, b.y, b.z);
    plane.renderOrder = 2;
    scene.add(plane);
    mist.push(plane);
    mistMaterials.push(mat);
  }

  return {
    ground,
    rocks,
    mist,
    update(atmo, elapsed) {
      for (const m of mistMaterials) {
        m.uniforms.uTime.value = elapsed;
        (m.uniforms.uColor.value as Color).copy(atmo.c.mist);
      }
    },
  };
}
