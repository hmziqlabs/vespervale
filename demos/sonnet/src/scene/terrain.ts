import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  FrontSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ATMO_HEADER, AtmosphereUniforms, patchLit } from './atmosphere';
import { MeshBuilder } from './builder';
import { RIVER_ROCKS, TREE_POS, WORLD, pathAmount, riverHalfWidth, riverX, terrainHeight } from './layout';
import { clamp, fbm2, lerp, noise2, rng, smoothstep } from './util';

const C = (h: number): Color => new Color(h);
const PAL = {
  moss: C(0x465a2c),
  lichen: C(0x7f8d4c),
  sage: C(0x8e9c70),
  gold: C(0xb8a867),
  dirt: C(0x8c7858),
  sand: C(0x9b9174),
  mud: C(0x3f3b30),
  rock: C(0x6d695f),
  fern: C(0x2f4a28),
};

function groundColor(x: number, z: number, h: number): Color {
  const col = new Color();
  const n1 = fbm2(x * 0.09, z * 0.09, 3);
  const n2 = fbm2(x * 0.5 + 9, z * 0.5, 2);
  col.copy(PAL.moss).lerp(PAL.lichen, smoothstep(-0.2, 0.45, n1));
  col.lerp(PAL.sage, smoothstep(0.1, 0.6, fbm2(x * 0.04 + 40, z * 0.04, 3)) * 0.6);
  col.lerp(PAL.gold, smoothstep(0.15, 0.55, n2 * 0.5 + n1) * 0.35);
  const cx = riverX(z);
  const w = riverHalfWidth(z);
  const d = Math.abs(x - cx);
  const shore = 1 - smoothstep(w * 1.0, w * 1.7, d);
  col.lerp(PAL.sand, shore * 0.6);
  col.lerp(PAL.mud, (1 - smoothstep(w * 0.7, w * 1.18, d)) * 0.85);
  const p = pathAmount(x, z);
  col.lerp(PAL.dirt, p * (0.75 + 0.25 * n2));
  // scattered rocky patches
  const rk = smoothstep(0.35, 0.65, fbm2(x * 0.22 + 70, z * 0.22, 3));
  col.lerp(PAL.rock, rk * 0.5 * (1 - p));
  // dark under the tree
  const dt = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);
  col.multiplyScalar(lerp(0.55, 1, smoothstep(2, 14, dt)));
  col.multiplyScalar(0.88 + 0.24 * (h > 0 ? 1 : 0.7));
  return col;
}

function axis(from: number, to: number, steps: [number, number][]): number[] {
  const out: number[] = [];
  const dir = Math.sign(to - from);
  let v = from;
  while (dir * (to - v) > 0) {
    out.push(v);
    const step = steps.find(([lim]) => dir * (lim - v) > 0)?.[1] ?? steps[steps.length - 1][1];
    v += dir * step;
  }
  out.push(to);
  return out;
}

export interface Vegetation {
  grass: InstancedMesh;
  ferns: InstancedMesh;
  flowers: InstancedMesh;
  grassMax: number;
  fernMax: number;
  flowerMax: number;
}

export interface TerrainHandle {
  group: Group;
  terrain: Mesh;
  veg: Vegetation;
  mist: InstancedMesh;
  mistMat: ShaderMaterial;
  rocks: InstancedMesh;
  setDensity(f: number): void;
}

export function createTerrain(atmo: AtmosphereUniforms): TerrainHandle {
  const group = new Group();

  // ---------------------------------------------------------------- ground mesh (graded grid: dense near camera)
  const xs = axis(-WORLD.halfWidth, WORLD.halfWidth, [[-50, 3], [-14, 1.4], [26, 0.8], [60, 1.4], [WORLD.halfWidth + 1, 3]]);
  const zs = axis(WORLD.nearZ, WORLD.farZ, [[60, 1.6], [28, 0.7], [-6, 0.8], [-44, 1.4], [-110, 2.4]]);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  let p = 0;
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const x = xs[i];
      const z = zs[j];
      const h = terrainHeight(x, z);
      pos[p] = x;
      pos[p + 1] = h;
      pos[p + 2] = z;
      const c = groundColor(x, z, h);
      col[p] = c.r;
      col[p + 1] = c.g;
      col[p + 2] = c.b;
      p += 3;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      const b = a + 1;
      const c = a + nx;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const tg = new BufferGeometry();
  tg.setAttribute('position', new BufferAttribute(pos, 3));
  tg.setAttribute('color', new BufferAttribute(col, 3));
  tg.setIndex(idx);
  tg.computeVertexNormals();
  const tm = new MeshLambertMaterial({ vertexColors: true });
  patchLit(tm, atmo, {
    color: `{
      float grain = vnoise(vWorld.xz * 2.2) * 0.5 + vnoise(vWorld.xz * 7.0) * 0.3 + vnoise(vWorld.xz * 19.0) * 0.2;
      diffuseColor.rgb *= 0.82 + 0.36 * grain;
    }`,
  });
  const terrain = new Mesh(tg, tm);
  terrain.receiveShadow = true;
  terrain.name = 'terrain';
  group.add(terrain);

  // ---------------------------------------------------------------- rocks
  const rockGeo = buildRockGeometry();
  const rockMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  patchLit(rockMat, atmo, {
    color: 'float wet = 1.0 - smoothstep(0.05, 0.85, vWorld.y); diffuseColor.rgb *= mix(1.0, 0.52, wet);',
    roughness: 'float wetR = 1.0 - smoothstep(0.05, 0.85, vWorld.y); roughnessFactor = mix(roughnessFactor, 0.22, wetR);',
  });
  const R = rng(404);
  const rockList: { pos: Vector3; s: Vector3; rot: number }[] = [];
  for (const [x, z, r] of RIVER_ROCKS) rockList.push({ pos: new Vector3(x, -0.1 - r * 0.2, z), s: new Vector3(r * 1.1, r * 0.85, r), rot: R() * 6.28 });
  const heroRocks: [number, number, number][] = [
    [-7.5, 35, 2.0],
    [11.5, 34, 1.5],
    [-18, 25, 1.6],
    [riverX(40) - riverHalfWidth(40) * 1.15, 40, 1.4],
    [riverX(42) + riverHalfWidth(42) * 1.2, 42, 1.9],
  ];
  for (const [x, z, r] of heroRocks) rockList.push({ pos: new Vector3(x, terrainHeight(x, z) - r * 0.25, z), s: new Vector3(r * 1.2, r * 0.8, r), rot: R() * 6.28 });
  for (let i = 0; i < 40; i++) {
    const z = lerp(44, -70, Math.pow(R(), 1.4));
    const side = R() < 0.5 ? -1 : 1;
    const x = riverX(z) + side * riverHalfWidth(z) * (1.05 + R() * 0.6);
    const r = 0.25 + R() * R() * 1.1;
    rockList.push({ pos: new Vector3(x, terrainHeight(x, z) - r * 0.25, z), s: new Vector3(r * (0.9 + R() * 0.5), r * (0.55 + R() * 0.4), r), rot: R() * 6.28 });
  }
  for (let i = 0; i < 26; i++) {
    const x = lerp(-48, 40, R());
    const z = lerp(44, -30, R());
    if (Math.abs(x - riverX(z)) < riverHalfWidth(z) * 1.3) continue;
    const r = 0.2 + R() * R() * 0.9;
    rockList.push({ pos: new Vector3(x, terrainHeight(x, z) - r * 0.25, z), s: new Vector3(r, r * 0.6, r * 1.1), rot: R() * 6.28 });
  }
  const rocks = new InstancedMesh(rockGeo, rockMat, rockList.length);
  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  rockList.forEach((r, i) => {
    q.setFromAxisAngle(up, r.rot);
    m.compose(r.pos, q, r.s);
    rocks.setMatrixAt(i, m);
  });
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);

  // ---------------------------------------------------------------- fallen branches
  const fb = new MeshBuilder();
  const fallen: [number, number, number, number][] = [
    [-5.5, 12, 0.9, 5.5],
    [-20.5, 4, 2.2, 6.5],
    [-9, 26, 4.0, 4.2],
  ];
  for (const [x, z, ang, len] of fallen) {
    const pts: Vector3[] = [];
    const rad: number[] = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      const px = x + Math.cos(ang) * len * t + Math.sin(t * 5) * 0.2;
      const pz = z + Math.sin(ang) * len * t;
      pts.push(new Vector3(px, terrainHeight(px, pz) + 0.12 + 0.1 * Math.sin(t * 6), pz));
      rad.push(lerp(0.32, 0.07, t));
    }
    fb.addTube(pts, rad, 6, (_i, t, th) => {
      const c = new Color(0x4a4036).lerp(new Color(0x8a9560), noise2(th * 2, t * 4) * 0.4 + 0.2);
      return [c.r, c.g, c.b];
    });
  }
  const fallenMesh = new Mesh(fb.build(), (() => {
    const mt = new MeshLambertMaterial({ vertexColors: true });
    patchLit(mt, atmo);
    return mt;
  })());
  fallenMesh.castShadow = true;
  fallenMesh.receiveShadow = true;
  group.add(fallenMesh);

  // ---------------------------------------------------------------- vegetation
  const veg = buildVegetation(atmo, R);
  group.add(veg.grass, veg.ferns, veg.flowers);

  // ---------------------------------------------------------------- distant conifers: the old forest's edge
  const pineGeo = (() => {
    const parts: BufferGeometry[] = [];
    [[0, 1.0, 2.2], [1.1, 0.78, 2.0], [2.1, 0.55, 1.8]].forEach(([y, r, h], k) => {
      const c = new ConeGeometry(r, h, 7, 1, true);
      c.translate(0, y + h / 2, 0);
      const n = c.attributes.position.count;
      const cols: number[] = [];
      for (let i = 0; i < n; i++) {
        const t = clamp((c.attributes.position.getY(i) - y) / h, 0, 1);
        const g = 0.5 + 0.5 * t + k * 0.05;
        cols.push(0.05 * g, 0.12 * g, 0.07 * g);
      }
      c.setAttribute('color', new Float32BufferAttribute(cols, 3));
      parts.push(c.toNonIndexed());
    });
    return mergeGeometries(parts) as BufferGeometry;
  })();
  const pineMat = new MeshLambertMaterial({ vertexColors: true });
  patchLit(pineMat, atmo);
  const pv = new Vector3();
  const sv = new Vector3();
  const PINES = 420;
  const pines = new InstancedMesh(pineGeo, pineMat, PINES);
  let pn = 0;
  for (let t = 0; t < PINES * 30 && pn < PINES; t++) {
    const x = lerp(-120, 120, R());
    const z = lerp(14, -100, Math.pow(R(), 0.8));
    const cx = riverX(z);
    if (Math.abs(x - cx) < riverHalfWidth(z) * 1.6) continue;
    if (Math.hypot(x - TREE_POS.x, (z - TREE_POS.z) * 1.2) < 20 || z > -26) continue;
    const forest = smoothstep(0.0, 0.4, fbm2(x * 0.03 + 12, z * 0.03, 3)) * (0.35 + 0.65 * smoothstep(-8, -50, z) + 0.6 * smoothstep(12, 45, Math.abs(x - cx)));
    if (R() > forest * 0.8 || (Math.abs(x - cx) < 38 && z < -50 && R() < 0.8)) continue;
    const y = terrainHeight(x, z);
    if (y < 0.2) continue;
    const s = lerp(0.9, 2.3, R()) * (1 + 0.45 * smoothstep(-20, -90, z));
    q.setFromAxisAngle(up, R() * 6.28);
    m.compose(pv.set(x, y - 0.2, z), q, sv.set(s * 0.8, s * lerp(0.9, 1.5, R()), s * 0.8));
    pines.setMatrixAt(pn++, m);
  }
  pines.count = pn;
  pines.frustumCulled = false;
  group.add(pines);

  // ---------------------------------------------------------------- mist puffs along the river
  const MIST = 72;
  const mistGeo = new PlaneGeometry(1, 1);
  const mistMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...atmo, uMistAmt: { value: 0.3 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vC; varying float vSeed;
      uniform float uTime;
      void main(){
        mat4 m = modelMatrix * instanceMatrix;
        vec3 c = m[3].xyz;
        c.x += sin(uTime * 0.05 + c.z * 0.3) * 1.5;
        float size = length(m[0].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = c + (right * position.x + upv * position.y * 0.35) * size;
        vUv = position.xy * 2.0; vC = c; vSeed = fract(c.x * 0.137 + c.z * 0.291);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vC; varying float vSeed;
      uniform float uMistAmt;
      ${ATMO_HEADER}
      void main(){
        float r = length(vUv * vec2(1.0, 1.7));
        float n = fbm(vUv * 1.7 + vSeed * 40.0 + uTime * 0.02);
        float a = smoothstep(1.0, 0.0, r) * smoothstep(0.25, 0.85, n + 0.35 * (1.0 - r));
        vec3 vd = normalize(vC - cameraPosition);
        float dist = length(vC - cameraPosition);
        float fade = smoothstep(6.0, 26.0, dist);
        vec3 col = atmoFogColor(vd) * 1.12 + uSunGlow * uGlowAmt * 0.1;
        gl_FragColor = vec4(col, a * a * 0.62 * uMistAmt * fade);
      }`,
  });
  const mist = new InstancedMesh(mistGeo, mistMat, MIST);
  mist.frustumCulled = false;
  mist.renderOrder = 3;
  for (let i = 0; i < MIST; i++) {
    const z = lerp(36, -96, i / MIST) + (R() - 0.5) * 4;
    const x = riverX(z) + (R() - 0.5) * riverHalfWidth(z) * 3.2;
    const size = lerp(9, 22, R()) * lerp(1, 1.6, smoothstep(0, -80, z));
    m.makeScale(size, size, size).setPosition(x, 0.7 + R() * 1.6, z);
    mist.setMatrixAt(i, m);
  }
  group.add(mist);

  const setDensity = (f: number): void => {
    veg.grass.count = Math.floor(veg.grassMax * f);
    veg.ferns.count = Math.floor(veg.fernMax * Math.min(1, f * 1.2));
    veg.flowers.count = Math.floor(veg.flowerMax * f);
    mist.count = Math.floor(MIST * (0.45 + 0.55 * f));
  };
  return { group, terrain, veg, mist, mistMat, rocks, setDensity };
}

function buildRockGeometry(): BufferGeometry {
  const g = new IcosahedronGeometry(1, 2);
  const pos = g.attributes.position as BufferAttribute;
  const col: number[] = [];
  const v = new Vector3();
  const cRock = new Color(0x6f6b62);
  const cLight = new Color(0x8d8a80);
  const cMoss = new Color(0x4d6a30);
  const tmp = new Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const n = noise2(v.x * 2.1 + 3, v.y * 2.1 + v.z * 1.7) * 0.28 + noise2(v.x * 5.3, v.z * 5.3 + v.y * 4.1) * 0.1;
    const facet = Math.round(n * 7) / 7; // chunky facets
    v.multiplyScalar(1 + facet * 0.6 + n * 0.4);
    pos.setXYZ(i, v.x, v.y * 0.95, v.z);
  }
  g.computeVertexNormals();
  const nor = g.attributes.normal as BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const up = nor.getY(i);
    const nn = noise2(pos.getX(i) * 3 + 8, pos.getZ(i) * 3);
    tmp.copy(cRock).lerp(cLight, clamp(nn * 0.6 + 0.3, 0, 1));
    tmp.lerp(cMoss, smoothstep(0.35, 0.8, up + nn * 0.25) * 0.85);
    col.push(tmp.r, tmp.g, tmp.b);
  }
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

function buildVegetation(atmo: AtmosphereUniforms, R: () => number): Vegetation {
  // ---- grass clump: 5 blades, two-sided, upward-biased normals so Lambert lights them like a lawn
  const grassGeo = (() => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const r = rng(9);
    const BL = 5;
    for (let b = 0; b < BL; b++) {
      const ang = r() * Math.PI * 2;
      const ox = (r() - 0.5) * 0.22;
      const oz = (r() - 0.5) * 0.22;
      const h = 0.7 + r() * 0.6;
      const w = 0.04 + r() * 0.02;
      const lean = 0.25 + r() * 0.35;
      const cx = Math.cos(ang);
      const cz = Math.sin(ang);
      const levels = [0, 0.5, 1];
      for (const side of [1, -1]) {
        const base = pos.length / 3;
        levels.forEach((t, li) => {
          const wid = w * (1 - t * t * 0.95) * (li === 2 ? 0 : 1);
          const px = ox + cx * lean * t * t * h;
          const pz = oz + cz * lean * t * t * h;
          const sx = -cz * wid * side;
          const sz = cx * wid * side;
          const nrm = new Vector3(cx * 0.3, 1, cz * 0.3).normalize();
          for (const sgn of li === 2 ? [0] : [-1, 1]) {
            pos.push(px + sx * sgn * (side === 1 ? 1 : 1), h * t, pz + sz * sgn);
            nor.push(nrm.x, nrm.y, nrm.z);
            const k = 0.35 + 0.75 * t;
            col.push(k * 0.8, k, k * 0.62);
          }
        });
        // quad rows 0-1, 1-2 (tip is single vertex)
        idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  })();

  const swayCode = `{
    float ph = uTime * 1.5 + wpos.x * 0.33 + wpos.z * 0.27;
    float s = (sin(ph) * 0.6 + sin(ph * 2.1 + 1.3) * 0.25 + 0.15) * uWind;
    float k = position.y * position.y;
    transformed.x += s * k * 0.16;
    transformed.z += cos(ph * 0.8) * k * 0.08 * uWind;
  }`;
  const grassMat = new MeshLambertMaterial({ vertexColors: true, side: FrontSide });
  patchLit(grassMat, atmo, { vertex: swayCode });
  const grassMax = 3200;
  const grass = new InstancedMesh(grassGeo, grassMat, grassMax);
  grass.receiveShadow = true;
  grass.frustumCulled = false;

  const m = new Matrix4();
  const q = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const pv = new Vector3();
  const sv = new Vector3();
  const color = new Color();
  const gcols = [C(0x6f8a3a), C(0x889a48), C(0x5a7432), C(0x9aa456), C(0xb0a860), C(0x4f6a30)];
  let placed = 0;
  let tries = 0;
  while (placed < grassMax && tries < grassMax * 12) {
    tries++;
    // density falls off with distance from the camera: most blades live in the near field
    const z = lerp(46, -42, Math.pow(R(), 1.55));
    const x = lerp(-62, 70, R());
    const cx = riverX(z);
    const d = Math.abs(x - cx);
    const w = riverHalfWidth(z);
    if (d < w * 1.18) continue;
    if (pathAmount(x, z) > 0.45 && R() < 0.92) continue;
    if (Math.hypot(x - TREE_POS.x, z - TREE_POS.z) < 3.2) continue;
    const y = terrainHeight(x, z);
    if (y < 0.02) continue;
    const patch = fbm2(x * 0.12, z * 0.12, 2);
    if (patch < -0.28 && R() < 0.8) continue;
    const s = lerp(0.45, 1.0, R()) * lerp(1.1, 0.8, smoothstep(10, -40, z)) * (1.0 + 0.35 * (1 - smoothstep(w * 1.2, w * 3, d)));
    q.setFromAxisAngle(up, R() * 6.28);
    pv.set(x, y - 0.02, z);
    sv.set(s, s * lerp(0.8, 1.4, R()), s);
    m.compose(pv, q, sv);
    grass.setMatrixAt(placed, m);
    color.copy(gcols[Math.floor(R() * gcols.length)]).multiplyScalar(0.8 + 0.4 * R());
    grass.setColorAt(placed, color);
    placed++;
  }
  grass.count = placed;

  // ---- ferns
  const fernGeo = (() => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const FR = 8;
    const SEG = 5;
    for (let f = 0; f < FR; f++) {
      const ang = (f / FR) * Math.PI * 2 + 0.3 * Math.sin(f * 3);
      const len = 0.9 + 0.35 * Math.sin(f * 2.3 + 1);
      const cx = Math.cos(ang);
      const cz = Math.sin(ang);
      for (const side of [1, -1]) {
        const base = pos.length / 3;
        for (let s = 0; s <= SEG; s++) {
          const t = s / SEG;
          const rr = t * len;
          const yy = 0.35 + Math.sin(t * 2.2) * 0.55 * len - t * t * 0.55 * len;
          const wd = Math.sin(Math.min(t * 3.14, 3.14) * 0.9 + 0.2) * 0.17 * (1 - t * 0.45) * (s === SEG ? 0 : 1);
          for (const sgn of s === SEG ? [0] : [-1, 1]) {
            pos.push(cx * rr - cz * wd * sgn, yy, cz * rr + cx * wd * sgn);
            nor.push(cx * 0.35, 0.95, cz * 0.35);
            const k = 0.45 + 0.65 * t;
            col.push(k * 0.85, k, k * 0.7);
          }
        }
        for (let s = 0; s < SEG; s++) {
          const a = base + s * 2;
          if (s === SEG - 1) {
            idx.push(a, a + 1, a + 2);
          } else {
            idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          }
        }
        if (side === -1) {
          for (let k = idx.length - (SEG - 1) * 6 - 3; k < idx.length; k += 3) {
            const t = idx[k + 1];
            idx[k + 1] = idx[k + 2];
            idx[k + 2] = t;
          }
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  })();
  const fernMat = new MeshLambertMaterial({ vertexColors: true, side: FrontSide });
  patchLit(fernMat, atmo, {
    vertex: `{ float ph = uTime * 1.1 + wpos.x * 0.4 + wpos.z * 0.3; transformed.y += sin(ph + length(position.xz) * 3.0) * 0.03 * position.y * uWind; transformed.x += sin(ph) * 0.04 * position.y * uWind; }`,
  });
  const fernMax = 420;
  const ferns = new InstancedMesh(fernGeo, fernMat, fernMax);
  ferns.receiveShadow = true;
  ferns.frustumCulled = false;
  placed = 0;
  tries = 0;
  const fcols = [C(0x3d6030), C(0x4d7036), C(0x5b7a3a), C(0x35552c)];
  while (placed < fernMax && tries < fernMax * 40) {
    tries++;
    const z = lerp(44, -30, Math.pow(R(), 1.2));
    const x = lerp(-60, 30, R());
    if (Math.abs(x - riverX(z)) < riverHalfWidth(z) * 1.3) continue;
    if (pathAmount(x, z) > 0.2) continue;
    const near = Math.hypot(x - TREE_POS.x, z - TREE_POS.z);
    if (near < 4) continue;
    if (R() > 0.35 + 0.65 * smoothstep(24, 6, near) + 0.3 * smoothstep(-0.1, 0.4, fbm2(x * 0.1 + 5, z * 0.1, 2))) continue;
    const y = terrainHeight(x, z);
    if (y < 0.05) continue;
    const s = lerp(0.8, 1.7, R());
    q.setFromAxisAngle(up, R() * 6.28);
    m.compose(pv.set(x, y - 0.03, z), q, sv.set(s, s * lerp(0.8, 1.2, R()), s));
    ferns.setMatrixAt(placed, m);
    color.copy(fcols[Math.floor(R() * fcols.length)]).multiplyScalar(0.85 + 0.3 * R());
    ferns.setColorAt(placed, color);
    placed++;
  }
  ferns.count = placed;

  // ---- flowers: a stalk with a six-petal head
  const flowerGeo = (() => {
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const stem = (): void => {
      const b = pos.length / 3;
      pos.push(-0.012, 0, 0, 0.012, 0, 0, 0.008, 0.5, 0, -0.008, 0.5, 0);
      for (let i = 0; i < 4; i++) {
        nor.push(0, 1, 0.2);
        col.push(0.25, 0.4, 0.18);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 2, b + 1, b, b + 3, b + 2);
    };
    stem();
    const centre = pos.length / 3;
    pos.push(0, 0.52, 0);
    nor.push(0, 1, 0);
    col.push(1.7, 1.45, 0.6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = pos.length / 3;
      pos.push(Math.cos(a - 0.38) * 0.1, 0.55, Math.sin(a - 0.38) * 0.1, Math.cos(a + 0.38) * 0.1, 0.55, Math.sin(a + 0.38) * 0.1, Math.cos(a) * 0.17, 0.5, Math.sin(a) * 0.17);
      for (let k = 0; k < 3; k++) {
        nor.push(0, 1, 0);
        col.push(1, 1, 1);
      }
      idx.push(centre, b, b + 1, b, b + 2, b + 1, centre, b + 1, b, b + 1, b + 2, b);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    return g;
  })();
  const flowerMat = new MeshLambertMaterial({ vertexColors: true, side: FrontSide });
  patchLit(flowerMat, atmo, { vertex: 'transformed.x += sin(uTime * 1.4 + wpos.x * 0.5 + wpos.z) * 0.05 * position.y * uWind;' });
  const flowerMax = 300;
  const flowers = new InstancedMesh(flowerGeo, flowerMat, flowerMax);
  flowers.frustumCulled = false;
  placed = 0;
  tries = 0;
  const fl = [C(0xefe9d6), C(0xe0b85a), C(0xb48ab0), C(0xd8798a), C(0xf4efe0), C(0x8f9ad0)];
  while (placed < flowerMax && tries < flowerMax * 50) {
    tries++;
    const z = lerp(44, -8, Math.pow(R(), 1.1));
    const x = lerp(-34, 36, R());
    if (Math.abs(x - riverX(z)) < riverHalfWidth(z) * 1.3) continue;
    if (fbm2(x * 0.18 + 90, z * 0.18, 2) < 0.02) continue; // flowers grow in drifts
    const y = terrainHeight(x, z);
    if (y < 0.05) continue;
    const s = lerp(0.7, 1.4, R());
    q.setFromAxisAngle(up, R() * 6.28);
    m.compose(pv.set(x, y - 0.02, z), q, sv.set(s, s * lerp(0.7, 1.4, R()), s));
    flowers.setMatrixAt(placed, m);
    const pick = fl[Math.floor(R() * fl.length)];
    flowers.setColorAt(placed, pick);
    placed++;
  }
  flowers.count = placed;
  return { grass, ferns, flowers, grassMax: grass.count, fernMax: ferns.count, flowerMax: flowers.count };
}
