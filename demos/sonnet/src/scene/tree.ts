import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { ATMO_HEADER, AtmosphereUniforms, patchLit } from './atmosphere';
import { MeshBuilder } from './builder';
import { EnvState } from './environment';
import { TREE_POS, terrainHeight } from './layout';
import { clamp, lerp, noise2, rng, smoothstep } from './util';

export const TREE_SCALE = 0.95;
const TRUNK_TOP = 9.0;
/** Ring angle (x,z plane) the hollow faces: toward the hero camera, nudged so it is not perfectly frontal. */
const HOLLOW_THETA = Math.atan2(0.909, 0.416) + 0.1;
const HOLLOW_Y = 3.4;

const trunkCx = (y: number): number => 0.95 * Math.sin(y * 0.42 + 0.7) * smoothstep(0, 6, y);
const trunkCz = (y: number): number => 0.75 * Math.sin(y * 0.31 + 2.1) * smoothstep(0, 6, y);

const BARK_DARK = new Color(0x2e2822);
const BARK_LIGHT = new Color(0x6d6050);
const LICHEN = new Color(0x8c9a62);
const MOSS = new Color(0x3f5a2c);

type RGB = [number, number, number];
const tmpC = new Color();
function barkColor(theta: number, y: number, ridgeFreq: number, seed: number, mossy: number): RGB {
  const n = noise2(Math.cos(theta) * 2.4 + seed, Math.sin(theta) * 2.4 + y * 0.45);
  const ridge = 0.5 + 0.5 * Math.sin(theta * ridgeFreq + n * 4 + y * 0.4);
  tmpC.copy(BARK_DARK).lerp(BARK_LIGHT, clamp(ridge * 0.55 + n * 0.35 + 0.2, 0, 1));
  const lich = smoothstep(0.25, 0.6, noise2(theta * 1.7 + seed * 3, y * 0.5 + 4)) * 0.5;
  tmpC.lerp(LICHEN, lich * smoothstep(1.5, 5, y) * 0.8);
  tmpC.lerp(MOSS, clamp(mossy, 0, 1) * (0.5 + 0.5 * noise2(theta * 3 + seed, y * 1.1)));
  return [tmpC.r, tmpC.g, tmpC.b];
}

const angDiff = (a: number, b: number): number => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

interface LimbPoint {
  p: Vector3;
  r: number;
  level: number;
}

export interface TreeHandle {
  group: Group;
  hitMeshes: Mesh[];
  hollowWorld: Vector3;
  lanternWorld: Vector3[];
  leaves: InstancedMesh;
  update(env: EnvState, time: number, flare: number): void;
}

export function createTree(atmo: AtmosphereUniforms): TreeHandle {
  const R = rng(1847);
  const mb = new MeshBuilder();

  // ------------------------------------------------------------------ trunk
  const J = 120;
  const N = 96;
  const yBottom = -1.5;
  const rings: Vector3[][] = [];
  const cols: RGB[][] = [];
  const hol: number[][] = [];
  const rootAngles = [0.2, 1.05, 1.9, 2.75, 3.7, 4.5, 5.45];
  const rootAmp = [1.7, 1.2, 1.9, 1.4, 2.0, 1.3, 1.6];
  const trunkRadius = (y: number): number => 2.25 + 2.1 * Math.exp(-Math.max(y, 0) * 0.5) + 0.3 * smoothstep(7, 9.2, y);
  for (let j = 0; j < J + 3; j++) {
    const top = j >= J;
    const y = top ? TRUNK_TOP + (j - J + 1) * 0.3 : yBottom + (j / (J - 1)) * (TRUNK_TOP - yBottom);
    const shrink = top ? [0.8, 0.45, 0.08][j - J] : 1;
    const cx = trunkCx(Math.min(y, TRUNK_TOP));
    const cz = trunkCz(Math.min(y, TRUNK_TOP));
    const ring: Vector3[] = [];
    const rc: RGB[] = [];
    const rh: number[] = [];
    for (let i = 0; i < N; i++) {
      const th = (i / N) * Math.PI * 2;
      let r = trunkRadius(y);
      const lobes =
        1 +
        0.085 * Math.sin(5 * (th + 0.3 * y) + 1.0) +
        0.06 * Math.sin(9 * th - 0.55 * y + 1.3) +
        0.12 * noise2(Math.cos(th) * 2.2 + y * 0.35, Math.sin(th) * 2.2 + 3.1) +
        0.03 * Math.sin(th * 24 + noise2(th * 3, y * 0.6) * 5);
      r *= lobes;
      let flare = 0;
      for (let k = 0; k < rootAngles.length; k++) {
        const c = Math.max(Math.cos(angDiff(th, rootAngles[k] + 0.05 * y)), 0);
        flare += rootAmp[k] * Math.pow(c, 7) * Math.exp(-Math.max(y, 0) * 0.62);
      }
      r += flare;
      // the hollow: a deep arched depression with a thick bark lip
      const dth = angDiff(th, HOLLOW_THETA) / 0.72;
      const dy0 = (y - HOLLOW_Y) / 3.3;
      const dy = dy0 > 0 ? dy0 * 0.82 : dy0 * 1.05;
      const q = Math.pow(Math.abs(dth), 2.2) + dy * dy;
      const W = 1 - smoothstep(0.5, 1.0, q);
      const lip = Math.exp(-Math.pow((q - 1.12) / 0.2, 2));
      r *= 1 - 0.68 * W + 0.12 * lip;
      r *= shrink;
      ring.push(new Vector3(cx + Math.cos(th) * r, y, cz + Math.sin(th) * r));
      const mossy = (1 - smoothstep(0.3, 2.6, y)) * 0.9;
      const c = barkColor(th, y, 22, 1.7, mossy);
      const dark = 1 - 0.97 * smoothstep(0.02, 0.6, W);
      const lipB = 1 + 0.7 * lip;
      rc.push([c[0] * dark * lipB, c[1] * dark * lipB, c[2] * dark * lipB * (1 + 0.5 * W)]);
      rh.push(smoothstep(0.05, 0.95, W));
    }
    rings.push(ring);
    cols.push(rc);
    hol.push(rh);
  }
  mb.addGrid(rings, cols, hol);

  // ------------------------------------------------------------------ roots
  for (let k = 0; k < rootAngles.length; k++) {
    const th = rootAngles[k] + 0.02;
    const len = 5.5 + rootAmp[k] * 2.2;
    const pts: Vector3[] = [];
    const radii: number[] = [];
    const steps = 12;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const rr = 2.6 + t * len;
      const wig = Math.sin(t * 5 + k * 2) * 0.5 * t;
      const a = th + wig * 0.15;
      pts.push(new Vector3(Math.cos(a) * rr, 0.9 * (1 - t) - 0.5 * t * t - 0.1, Math.sin(a) * rr));
      radii.push(lerp(1.05 + rootAmp[k] * 0.15, 0.14, Math.pow(t, 0.8)));
    }
    mb.addTube(pts, radii, 8, (_i, t, thetaR) => barkColor(thetaR, 0.5, 14, k, 0.7 + t * 0.3));
  }

  // ------------------------------------------------------------------ limbs
  const limbPoints: LimbPoint[] = [];
  const leafSites: { p: Vector3; w: number }[] = [];
  const lanternCandidates: Vector3[] = [];
  const LEVEL = [
    { steps: 20, sides: 11, wob: 0.17, slope: 0.7 },
    { steps: 14, sides: 8, wob: 0.26, slope: 0.55 },
    { steps: 10, sides: 6, wob: 0.34, slope: 0.4 },
    { steps: 7, sides: 5, wob: 0.42, slope: 0.3 },
  ];

  const grow = (start: Vector3, dir0: Vector3, len: number, r0: number, r1: number, level: number, seed: number): void => {
    const L = LEVEL[level];
    const d = dir0.clone().normalize();
    const pts: Vector3[] = [start.clone()];
    const radii: number[] = [r0];
    const seg = len / L.steps;
    for (let s = 1; s <= L.steps; s++) {
      const f = s / L.steps;
      d.x += noise2(s * 0.33 + seed, seed * 1.7) * L.wob;
      d.y += noise2(s * 0.33 + seed * 2.3, 11.1) * L.wob * 0.7 + (0.05 - 0.17 * f * f) * L.slope;
      d.z += noise2(s * 0.33 + seed * 3.1, 5.7) * L.wob;
      d.normalize();
      if (d.y < -0.55) d.y = -0.55;
      d.normalize();
      const p = pts[s - 1].clone().addScaledVector(d, seg);
      pts.push(p);
      radii.push(lerp(r0, r1, Math.pow(f, 0.85)));
    }
    mb.addTube(
      pts,
      radii,
      L.sides,
      (_i, t, th) => barkColor(th, pts[Math.min(Math.floor(t * L.steps), L.steps)].y, 14, seed, 0),
      (t, th) => 0.07 * noise2(th * 2 + seed, t * 6),
    );
    for (let s = 0; s <= L.steps; s++) limbPoints.push({ p: pts[s], r: radii[s], level });
    if (level === 1 || level === 2) {
      for (let s = 3; s <= L.steps; s += 3) lanternCandidates.push(pts[s]);
    }
    // foliage sites
    if (level >= 1) {
      for (let s = Math.floor(L.steps * 0.35); s <= L.steps; s++) {
        if (R() < (level === 1 ? 0.18 : level === 2 ? 0.45 : 0.7) || s === L.steps) leafSites.push({ p: pts[s], w: s === L.steps ? 1.4 : 1 });
      }
    }
    // children
    if (level < 3) {
      const nChild = level === 0 ? 4 : level === 1 ? 3 : 2;
      for (let k = 0; k < nChild; k++) {
        const t = 0.3 + (0.66 * (k + R() * 0.7)) / nChild;
        const idx = Math.min(Math.floor(t * L.steps), L.steps - 1);
        const p = pts[idx];
        const ld = new Vector3().subVectors(pts[idx + 1], pts[idx]).normalize();
        const axis = new Vector3().crossVectors(ld, new Vector3(R() - 0.5, R() - 0.3, R() - 0.5)).normalize();
        const nd = ld.clone().applyAxisAngle(axis, 0.55 + R() * 0.75);
        nd.y += 0.18;
        const cr = radii[idx] * 0.66;
        grow(p.clone(), nd, len * (0.46 + 0.2 * R()) * (level === 0 ? 1.05 : 1), cr, cr * 0.2, level + 1, seed * 1.31 + k * 4.7 + 1);
      }
    }
  };

  const nLimbs = 7;
  for (let k = 0; k < nLimbs; k++) {
    const a = 0.4 + k * 2.4;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    const y0 = 7.4 + R() * 2.0;
    const start = new Vector3(trunkCx(y0) + ox * 1.2, y0, trunkCz(y0) + oz * 1.2);
    const dir = new Vector3(ox, 0.75 + R() * 0.5, oz);
    grow(start, dir, 8.5 + R() * 3, 1.2 - R() * 0.12, 0.3, 0, k * 3.7 + 1);
  }
  // signature limb reaching over the river (+x) and a low one on the face holding lanterns
  grow(new Vector3(trunkCx(8.2) + 1.3, 8.2, trunkCz(8.2) + 0.3), new Vector3(1, 0.42, 0.28), 13, 1.15, 0.28, 0, 91);
  grow(new Vector3(trunkCx(6.9) - 1.4, 6.9, trunkCz(6.9) + 0.8), new Vector3(-0.8, 0.3, 0.6), 8, 0.85, 0.22, 0, 157);

  // ------------------------------------------------------------------ lanterns
  const front = new Vector3(Math.cos(HOLLOW_THETA), 0, Math.sin(HOLLOW_THETA));
  const lanternPos: Vector3[] = [];
  const stringTop: Vector3[] = [];
  const cands = lanternCandidates
    .filter((p) => p.y > 5 && p.y < 15 && new Vector3(p.x - trunkCx(p.y), 0, p.z - trunkCz(p.y)).dot(front) > 0.2)
    .sort(() => R() - 0.5);
  for (const c of cands) {
    if (lanternPos.length >= 10) break;
    const drop = 1.0 + R() * 1.3;
    const lp = new Vector3(c.x, c.y - drop, c.z);
    if (lanternPos.every((q) => q.distanceTo(lp) > 2.4)) {
      lanternPos.push(lp);
      stringTop.push(c.clone());
    }
  }
  for (let i = 0; i < lanternPos.length; i++) {
    const top = stringTop[i];
    const bot = lanternPos[i];
    mb.addTube([top.clone(), bot.clone().add(new Vector3(0, 0.34, 0))], [0.018, 0.018], 3, () => [0.03, 0.025, 0.02], undefined, false);
  }

  const trunkGeo = mb.build();
  const trunkMat = new MeshLambertMaterial({ vertexColors: true });
  const trunkFlare = { value: 0 };
  patchLit(trunkMat, atmo, {
    uniforms: { uFlare: trunkFlare },
    vertHeader: 'attribute float aHollow; varying float vHollow;',
    vertex: 'vHollow = aHollow;',
    fragHeader: 'varying float vHollow; uniform float uFlare;',
    emissive: `{
      float pulse = 0.9 + 0.1 * sin(uTime * 2.1 + vWorld.y) + 0.05 * sin(uTime * 5.3);
      float g = vHollow * vHollow * (0.25 + 0.75 * smoothstep(0.5, 1.0, vHollow));
      totalEmissiveRadiance += vec3(1.0, 0.52, 0.17) * g * (uLantern + uFlare) * 1.35 * pulse;
    }`,
  });
  const trunk = new Mesh(trunkGeo, trunkMat);
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  trunk.name = 'hollow-tree';

  // ------------------------------------------------------------------ leaf clusters
  const leafGeo = buildLeafClusterGeometry(rng(5));
  const canopyCenter = new Vector3(2, 14.5, 1);
  // choose cluster positions from the foliage sites
  const sites = leafSites.sort(() => R() - 0.5);
  const COUNT = 1500;
  const leafMat = new ShaderMaterial({
    side: DoubleSide,
    uniforms: { ...atmo },
    vertexShader: /* glsl */ `
      attribute vec4 aInst; attribute float aLeaf;
      uniform float uTime; uniform float uWind;
      varying vec3 vWorld; varying vec3 vN; varying vec4 vInst; varying float vLeaf;
      void main(){
        mat4 m = modelMatrix * instanceMatrix;
        vec4 wp = m * vec4(position, 1.0);
        vec3 center = m[3].xyz;
        float h = clamp((center.y - 5.0) / 14.0, 0.0, 1.0);
        float ph = uTime * 1.25 + center.x * 0.35 + center.z * 0.22 + aInst.x * 6.0;
        vec3 sway = vec3(sin(ph) + 0.5 * sin(ph * 2.3 + 1.0), 0.3 * sin(ph * 1.7), 0.7 * cos(ph * 0.9)) * (0.05 + 0.13 * h) * uWind;
        sway += vec3(sin(uTime * 3.0 + aLeaf * 40.0), cos(uTime * 2.6 + aLeaf * 30.0), sin(uTime * 3.4 + aLeaf * 20.0)) * 0.035 * uWind;
        wp.xyz += sway;
        vWorld = wp.xyz;
        vN = normalize(mat3(m) * normal);
        vInst = aInst; vLeaf = aLeaf;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld; varying vec3 vN; varying vec4 vInst; varying float vLeaf;
      ${ATMO_HEADER}
      void main(){
        float seed = vInst.x, ao = vInst.y, prox = vInst.z, hue = vInst.w;
        vec3 N = normalize(vN);
        float ndl = dot(N, uLightDir);
        float wrap = clamp(ndl * 0.5 + 0.5, 0.0, 1.0);
        float lightTerm = wrap * wrap * (0.3 + 0.7 * ao) + 0.1 * N.y;
        vec3 col = mix(uLeafShade, uLeafLit, clamp(lightTerm * 1.15, 0.0, 1.0));
        col *= 0.8 + 0.4 * seed * (0.6 + 0.4 * vLeaf);
        col = mix(col, col * vec3(1.22, 0.96, 0.62), hue * (0.35 + 0.3 * uDay));
        vec3 viewDir = normalize(vWorld - cameraPosition);
        float back = pow(max(dot(viewDir, uLightDir), 0.0), 4.0);
        col += uLeafLit * uLightCol * back * (0.18 + 0.3 * ao) * (0.5 + 0.5 * vLeaf);
        col += vec3(1.0, 0.45, 0.12) * prox * uLantern * (0.18 + 0.22 * (1.0 - ao * 0.4)) * (0.9 + 0.1 * sin(uTime * 2.0 + seed * 20.0));
        gl_FragColor = vec4(applyAtmo(col, vWorld), 1.0);
      }`,
  });
  const leaves = new InstancedMesh(leafGeo, leafMat, COUNT);
  leaves.name = 'leaves';
  leaves.castShadow = true;
  leaves.frustumCulled = false;
  const inst = new Float32Array(COUNT * 4);
  const m4 = new Matrix4();
  const q = new Quaternion();
  const sc = new Vector3();
  const pos = new Vector3();
  const eul = new Euler();
  for (let i = 0; i < COUNT; i++) {
    const s = sites[i % sites.length];
    const off = new Vector3(R() - 0.5, (R() - 0.5) * 0.8, R() - 0.5).multiplyScalar(2.6 * s.w);
    pos.copy(s.p).add(off);
    pos.y = Math.max(pos.y, 7.2);
    eul.set(R() * 6.28, R() * 6.28, R() * 6.28);
    q.setFromEuler(eul);
    const scl = 0.8 + R() * 0.85;
    sc.set(scl, scl, scl);
    m4.compose(pos, q, sc);
    leaves.setMatrixAt(i, m4);
    const dc = pos.distanceTo(canopyCenter) / 11;
    const ao = clamp(smoothstep(0.15, 0.95, dc) * 0.8 + smoothstep(7, 17, pos.y) * 0.25, 0, 1);
    let prox = 0;
    for (const lp of lanternPos) prox = Math.max(prox, Math.exp(-Math.pow(pos.distanceTo(lp) / 3.2, 2)));
    inst[i * 4] = R();
    inst[i * 4 + 1] = ao;
    inst[i * 4 + 2] = prox;
    inst[i * 4 + 3] = R() < 0.3 ? R() : 0;
  }
  leafGeo.setAttribute('aInst', new InstancedBufferAttribute(inst, 4));
  leaves.instanceMatrix.needsUpdate = true;

  // ------------------------------------------------------------------ lantern bodies + glow sprites
  const lanternGeo = buildLanternGeometry();
  const lanternMat = new ShaderMaterial({
    uniforms: { ...atmo, uFlare: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld; varying float vY; varying float vPh;
      void main(){
        mat4 m = modelMatrix * instanceMatrix;
        vY = position.y; vPh = m[3].x * 3.1 + m[3].z * 1.7;
        vec4 wp = m * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld; varying float vY; varying float vPh;
      uniform float uFlare;
      ${ATMO_HEADER}
      void main(){
        float glass = smoothstep(0.2, 0.15, abs(vY));
        float pulse = 0.86 + 0.14 * sin(uTime * 2.0 + vPh) + 0.05 * sin(uTime * 6.1 + vPh * 2.0);
        float on = clamp(uLantern + uFlare, 0.0, 1.6);
        vec3 frame = vec3(0.035, 0.028, 0.022) + uHemiSky * 0.05;
        vec3 off = vec3(0.30, 0.22, 0.13) * (0.4 + 0.5 * uDay);
        vec3 lit = vec3(1.0, 0.56, 0.2) * (1.1 + 2.0 * (1.0 - abs(vY) * 2.0)) * pulse;
        vec3 col = mix(frame, mix(off, lit, clamp(on, 0.0, 1.0)), glass);
        col += vec3(1.0, 0.5, 0.15) * glass * max(on - 1.0, 0.0);
        gl_FragColor = vec4(applyAtmo(col, vWorld), 1.0);
      }`,
  });
  const lanterns = new InstancedMesh(lanternGeo, lanternMat, lanternPos.length);
  lanterns.frustumCulled = false;
  const glowGeo = new PlaneGeometry(1, 1);
  const glowMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { ...atmo, uFlare: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vPh;
      void main(){
        mat4 m = modelMatrix * instanceMatrix;
        vec3 c = m[3].xyz;
        float size = length(m[0].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = c + (right * position.x + upv * position.y) * size;
        vUv = position.xy * 2.0; vPh = c.x * 3.1 + c.z * 1.7;
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vPh;
      uniform float uLantern, uTime, uFlare;
      void main(){
        float r = length(vUv);
        float a = pow(max(1.0 - r, 0.0), 2.6) + 0.5 * pow(max(1.0 - r * 1.6, 0.0), 3.0);
        float pulse = 0.85 + 0.15 * sin(uTime * 2.0 + vPh);
        float on = uLantern + uFlare * 1.2;
        gl_FragColor = vec4(vec3(1.0, 0.55, 0.2) * a * on * pulse * 0.75, 1.0);
      }`,
  });
  const glows = new InstancedMesh(glowGeo, glowMat, lanternPos.length);
  glows.frustumCulled = false;
  glows.renderOrder = 5;
  const lm = new Matrix4();
  for (let i = 0; i < lanternPos.length; i++) {
    lm.makeTranslation(lanternPos[i].x, lanternPos[i].y, lanternPos[i].z);
    lanterns.setMatrixAt(i, lm);
    lm.makeScale(3.0, 3.0, 3.0).setPosition(lanternPos[i]);
    glows.setMatrixAt(i, lm);
  }

  // ------------------------------------------------------------------ hollow interior: a dark arch set inside the carved cavity
  const frontAngle = Math.atan2(front.x, front.z);
  const archMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...atmo, uFlare: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vWorld; uniform float uFlare;
      ${ATMO_HEADER}
      void main(){
        vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
        float top = max(p.y - 0.5, 0.0) / 0.5;
        float w = sqrt(max(1.0 - top * top, 0.0));
        float edge = smoothstep(w, w - 0.22, abs(p.x)) * smoothstep(0.0, 0.1, p.y);
        float on = clamp(uLantern + uFlare, 0.0, 1.6);
        float pulse = 0.9 + 0.1 * sin(uTime * 2.1) + 0.05 * sin(uTime * 5.3);
        vec2 q = vec2(p.x * 0.8, p.y - 0.28);
        float glow = exp(-dot(q, q) * 3.2) * on * pulse;
        vec3 col = vec3(0.012, 0.011, 0.012) + vec3(1.0, 0.5, 0.15) * glow * 1.5;
        col += vec3(1.0, 0.7, 0.35) * pow(glow, 3.0) * 0.8;
        gl_FragColor = vec4(applyAtmo(col, vWorld), edge * 0.97);
      }`,
  });
  const arch = new Mesh(new PlaneGeometry(3.0, 5.2), archMat);
  arch.position.set(trunkCx(HOLLOW_Y) + front.x * 1.35, HOLLOW_Y - 0.1, trunkCz(HOLLOW_Y) + front.z * 1.35);
  arch.rotation.y = frontAngle;
  arch.renderOrder = 2;

  // ------------------------------------------------------------------ group, lights, hit proxies
  const group = new Group();
  const gy = terrainHeight(TREE_POS.x, TREE_POS.z);
  group.position.set(TREE_POS.x, gy, TREE_POS.z);
  group.scale.setScalar(TREE_SCALE);
  group.rotation.y = 0;
  group.add(trunk, arch, leaves, lanterns, glows);

  const hollowLocal = new Vector3(trunkCx(HOLLOW_Y) + front.x * 2.6, HOLLOW_Y + 0.2, trunkCz(HOLLOW_Y) + front.z * 2.6);
  const hollowLight = new PointLight(0xffa04a, 0, 24, 2);
  hollowLight.position.copy(hollowLocal);
  const lanternLight = new PointLight(0xff9a40, 0, 30, 2);
  const lc = new Vector3();
  for (const p of lanternPos) lc.add(p);
  lc.multiplyScalar(1 / Math.max(lanternPos.length, 1));
  lanternLight.position.copy(lc).add(front.clone().multiplyScalar(2.5));
  group.add(hollowLight, lanternLight);

  const proxyMat = new MeshLambertMaterial();
  proxyMat.visible = false;
  const trunkProxy = new Mesh(new CylinderGeometry(4.6, 5.5, 11, 10), proxyMat);
  trunkProxy.position.set(0, 4.5, 0);
  const canopyProxy = new Mesh(new SphereGeometry(11.5, 12, 8), proxyMat);
  canopyProxy.position.copy(canopyCenter);
  canopyProxy.scale.set(1.15, 0.8, 1.1);
  group.add(trunkProxy, canopyProxy);
  group.updateMatrixWorld(true);

  const hollowWorld = hollowLocal.clone().applyMatrix4(group.matrixWorld);
  const lanternWorld = lanternPos.map((p) => p.clone().applyMatrix4(group.matrixWorld));

  const update = (env: EnvState, _time: number, flare: number): void => {
    const on = env.lanterns;
    hollowLight.intensity = (on * 150 + flare * 220) * 0.9;
    lanternLight.intensity = (on * 120 + flare * 200) * 0.9;
    trunkFlare.value = flare;
    (archMat.uniforms.uFlare as { value: number }).value = flare;
    (lanternMat.uniforms.uFlare as { value: number }).value = flare;
    (glowMat.uniforms.uFlare as { value: number }).value = flare;
  };

  return { group, hitMeshes: [trunkProxy, canopyProxy], hollowWorld, lanternWorld, leaves, update };
}

function buildLeafClusterGeometry(r: () => number): BufferGeometry {
  const LEAVES = 16;
  const pos: number[] = [];
  const nor: number[] = [];
  const leafId: number[] = [];
  const idx: number[] = [];
  const v = new Vector3();
  for (let i = 0; i < LEAVES; i++) {
    // leaf centre in a ball, biased to the surface so clusters read as soft domes
    const dir = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const rad = 0.35 + 0.6 * Math.cbrt(r());
    const c = dir.clone().multiplyScalar(rad);
    const axis = new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
    const side = new Vector3().crossVectors(axis, new Vector3(r() - 0.5, r() - 0.5, r() - 0.5)).normalize();
    const L = 0.5 + r() * 0.22;
    const W = 0.24 + r() * 0.12;
    const n = new Vector3().crossVectors(axis, side).normalize();
    const shadeN = dir.clone().multiplyScalar(0.8).addScaledVector(n, 0.25 * (r() < 0.5 ? -1 : 1)).normalize();
    const base = pos.length / 3;
    const verts = [
      c.clone().addScaledVector(axis, -L / 2),
      c.clone().addScaledVector(side, W / 2).addScaledVector(axis, 0.04).addScaledVector(n, 0.05),
      c.clone().addScaledVector(axis, L / 2),
      c.clone().addScaledVector(side, -W / 2).addScaledVector(axis, 0.04).addScaledVector(n, 0.05),
    ];
    for (const p of verts) {
      v.copy(p);
      pos.push(v.x, v.y, v.z);
      nor.push(shadeN.x, shadeN.y, shadeN.z);
      leafId.push(i / LEAVES);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('aLeaf', new Float32BufferAttribute(leafId, 1));
  g.setIndex(idx);
  return g;
}

function buildLanternGeometry(): BufferGeometry {
  const prof: [number, number][] = [
    [-0.27, 0.0],
    [-0.26, 0.1],
    [-0.19, 0.15],
    [0.19, 0.15],
    [0.25, 0.11],
    [0.3, 0.14],
    [0.42, 0.0],
  ];
  const sides = 6;
  const pos: number[] = [];
  const idx: number[] = [];
  for (const [y, r] of prof) {
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      pos.push(Math.cos(a) * r, y, Math.sin(a) * r);
    }
  }
  for (let j = 0; j < prof.length - 1; j++) {
    for (let s = 0; s < sides; s++) {
      const s1 = (s + 1) % sides;
      const a = j * sides + s;
      const b = j * sides + s1;
      const c = (j + 1) * sides + s;
      const d = (j + 1) * sides + s1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  return g;
}
