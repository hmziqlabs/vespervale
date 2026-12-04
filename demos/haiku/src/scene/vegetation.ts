import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, IcosahedronGeometry, InstancedMesh, Matrix4,
  MeshStandardMaterial, Quaternion, Scene, Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TAU } from '../core/math';
import { between, makeRng, type Rng } from '../core/rng';
import type { Atmosphere } from '../core/palette';
import { patchBend } from '../shaders/wind';
import { sampleGround, TREE_X, TREE_Z } from './geography';

const GRASS_COUNT = 2600;
const FERN_COUNT = 240;
const FLOWER_COUNT = 240;

/** A three-blade tuft, each blade a tapered strip of height 0..1 so the bend can key off position.y. */
function tuftGeometry(widthMul = 1): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (let k = 0; k < 5; k++) {
    const w = (0.13 - k * 0.012) * widthMul;
    const lean = 0.16 + (k % 3) * 0.11;
    const pos = [-w, 0, 0, w, 0, 0, -w * 0.7, 0.5, lean * 0.25, w * 0.7, 0.5, lean * 0.25, lean * 0.6, 1, lean];
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
    g.rotateY((k / 5) * TAU + 0.4);
    g.translate(0, 0, 0);
    parts.push(g.index ? g.toNonIndexed() : g);
  }
  const merged = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  merged.deleteAttribute('uv');
  merged.deleteAttribute('normal');
  merged.computeVertexNormals();
  const tp = merged.getAttribute('position');
  const tc: number[] = [];
  for (let i = 0; i < tp.count; i++) {
    const v = 0.6 + 0.55 * Math.min(1, Math.max(0, tp.getY(i)));
    tc.push(v, v * 1.04, v * 0.92);
  }
  merged.setAttribute('color', new Float32BufferAttribute(tc, 3));
  return merged;
}

function sphereGeometry(r: number): BufferGeometry {
  const g = new IcosahedronGeometry(r, 0);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  return g;
}

export interface Vegetation {
  update(atmo: Atmosphere, elapsed: number, density: number): void;
}

/** Grass, ferns and flowers as instanced draws. Every one of them bends in the wind. */
export function createVegetation(scene: Scene, seed: number): Vegetation {
  const rng: Rng = makeRng(seed);
  const up = new Vector3(0, 1, 0);
  const m = new Matrix4();
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();

  const grassMat = new MeshStandardMaterial({ roughness: 0.92, side: DoubleSide, vertexColors: true });
  grassMat.onBeforeCompile = (shader) => patchBend(shader, 0.24);
  grassMat.customProgramCacheKey = () => 'grass-bend';
  const grass = new InstancedMesh(tuftGeometry(), grassMat, GRASS_COUNT);
  grass.receiveShadow = true;

  const fernMat = new MeshStandardMaterial({ roughness: 0.85, side: DoubleSide, vertexColors: true });
  fernMat.onBeforeCompile = (shader) => patchBend(shader, 0.34);
  fernMat.customProgramCacheKey = () => 'fern-bend';
  const ferns = new InstancedMesh(tuftGeometry(1.8), fernMat, FERN_COUNT);
  ferns.receiveShadow = true;

  const flowerMat = new MeshStandardMaterial({ roughness: 0.6, emissive: new Color('#ffe6b0'), emissiveIntensity: 0.04 });
  flowerMat.onBeforeCompile = (shader) => patchBend(shader, 0.2);
  flowerMat.customProgramCacheKey = () => 'flower-bend';
  const flowers = new InstancedMesh(sphereGeometry(0.09), flowerMat, FLOWER_COUNT);

  const grassA = new Color('#6c8a4f');
  const grassB = new Color('#b5be80');
  const gold = new Color('#c9b97f');
  const fernCol = new Color('#5d8c66');
  const fernDark = new Color('#466f54');
  const flowerCols = ['#f1ead8', '#e8c15a', '#9d8fb0', '#f4f0e6'].map((c) => new Color(c));
  const tmp = new Color();

  let gN = 0;
  let fN = 0;
  let attempts = 0;
  while ((gN < GRASS_COUNT || fN < FERN_COUNT) && attempts < 60000) {
    attempts++;
    const x = between(rng, -58, 58);
    const z = 26 - 96 * Math.pow(rng(), 1.25);
    const g = sampleGround(x, z);
    if (g.dist < g.halfWidth + 0.9) continue;
    if (g.path < 1.4) continue;
    if (Math.hypot(x - TREE_X, z - TREE_Z) < 3.2) continue;
    if (g.h < -0.1) continue;
    const wantFern = fN < FERN_COUNT && rng() < 0.12;
    if (wantFern) {
      const sc = between(rng, 1.4, 2.3);
      q.setFromAxisAngle(up, rng() * TAU);
      m.compose(p.set(x, g.h, z), q, s.set(sc, sc * 0.9, sc));
      ferns.setMatrixAt(fN, m);
      tmp.copy(fernCol).lerp(fernDark, rng());
      ferns.setColorAt(fN, tmp);
      fN++;
    } else if (gN < GRASS_COUNT) {
      const sc = between(rng, 0.9, 1.4);
      q.setFromAxisAngle(up, rng() * TAU);
      m.compose(p.set(x, g.h, z), q, s.set(sc, between(rng, 0.35, 0.85), sc));
      grass.setMatrixAt(gN, m);
      tmp.copy(grassA).lerp(grassB, rng());
      if (rng() < 0.06) tmp.copy(gold);
      grass.setColorAt(gN, tmp);
      gN++;
    }
  }
  for (let i = gN; i < GRASS_COUNT; i++) grass.setMatrixAt(i, m.makeScale(0, 0, 0));
  for (let i = fN; i < FERN_COUNT; i++) ferns.setMatrixAt(i, m.makeScale(0, 0, 0));

  let fl = 0;
  attempts = 0;
  while (fl < FLOWER_COUNT && attempts < 40000) {
    attempts++;
    const x = between(rng, -40, 40);
    const z = 20 - 80 * Math.pow(rng(), 1.2);
    const g = sampleGround(x, z);
    if (g.dist < g.halfWidth + 1.2 || g.path < 1.1 || g.h < 0) continue;
    if (Math.hypot(x - TREE_X, z - TREE_Z) < 3.5) continue;
    const sc = between(rng, 0.7, 1.1);
    m.compose(p.set(x, g.h + between(rng, 0.45, 0.8), z), q.identity(), s.set(sc, sc, sc));
    flowers.setMatrixAt(fl, m);
    flowers.setColorAt(fl, flowerCols[Math.floor(rng() * flowerCols.length)]);
    fl++;
  }
  for (let i = fl; i < FLOWER_COUNT; i++) flowers.setMatrixAt(i, m.makeScale(0, 0, 0));

  for (const mesh of [grass, ferns, flowers]) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  return {
    update(atmo, elapsed, density) {
      grassMat.color.copy(atmo.c.grass);
      fernMat.color.copy(atmo.c.grass);
      flowerMat.emissiveIntensity = 0.02 + 0.2 * atmo.nightAmount;
      grass.count = Math.max(1, Math.round(GRASS_COUNT * density));
      ferns.count = Math.max(1, Math.round(FERN_COUNT * density));
      flowers.count = Math.max(1, Math.round(FLOWER_COUNT * density));
      void elapsed;
    },
  };
}
