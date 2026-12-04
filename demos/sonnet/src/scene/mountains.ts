import { BufferAttribute, BufferGeometry, Color, Mesh, ShaderMaterial } from 'three';
import { ATMO_HEADER, AtmosphereUniforms } from './atmosphere';
import { fbm2, ridged2, smoothstep } from './util';

interface LayerSpec {
  z: number;
  span: number;
  height: number;
  freq: number;
  seed: number;
  dipX: number;
  dipW: number;
  dipKeep: number; // fraction of height kept inside the valley gap
  haze: number;
  rock: number;
  forest: number; // 0..1 how much of the lower slopes is forested
  snowLine: number;
  heroes: ReadonlyArray<readonly [number, number, number]>; // x, halfWidth, height
}

const DEG19 = Math.tan((12 * Math.PI) / 180);
const camZ = 28;
const dist = (z: number): number => camZ - z;

/** Five receding ranges; the nearest are forested and dark, the farthest nearly dissolve into the sky. */
const LAYERS: LayerSpec[] = [
  { z: -112, span: 34, height: 30, freq: 0.012, seed: 3, dipX: dist(-112) * DEG19, dipW: 19, dipKeep: 0.12, haze: 0.2, rock: 0x3c3f3a, forest: 0.95, snowLine: 999, heroes: [] },
  { z: -150, span: 46, height: 44, freq: 0.009, seed: 11, dipX: dist(-150) * DEG19, dipW: 24, dipKeep: 0.18, haze: 0.4, rock: 0x464a54, forest: 0.7, snowLine: 999, heroes: [[-64, 22, 30]] },
  { z: -200, span: 56, height: 56, freq: 0.0075, seed: 23, dipX: dist(-200) * DEG19, dipW: 31, dipKeep: 0.2, haze: 0.58, rock: 0x585a68, forest: 0.35, snowLine: 62, heroes: [[-96, 30, 52], [-8, 20, 38]] },
  { z: -262, span: 66, height: 70, freq: 0.0062, seed: 37, dipX: dist(-262) * DEG19, dipW: 39, dipKeep: 0.22, haze: 0.74, rock: 0x626676, forest: 0.1, snowLine: 70, heroes: [[-32, 42, 64], [-150, 36, 58]] },
  { z: -340, span: 80, height: 86, freq: 0.005, seed: 53, dipX: dist(-340) * DEG19, dipW: 50, dipKeep: 0.26, haze: 0.88, rock: 0x6c7084, forest: 0, snowLine: 80, heroes: [[26, 52, 80], [-120, 44, 60], [190, 40, 50]] },
];

function layerHeight(spec: LayerSpec, x: number, u: number): number {
  const f = spec.freq;
  const ridge = ridged2(x * f * 3.2 + spec.seed, u * 1.7 + spec.seed * 0.3, 5);
  const mass = 0.55 + 0.5 * fbm2(x * f * 0.8 + spec.seed * 2.1, spec.seed, 3);
  let h = spec.height * mass * (0.38 + 0.78 * ridge);
  for (const [hx, hw, hh] of spec.heroes) {
    const d = (x - hx) / hw;
    // pointed massif: exp falloff with a noisy ridged crest
    h = Math.max(h, hh * Math.exp(-Math.abs(d) * 1.35) * (0.82 + 0.35 * ridged2(x * 0.05 + spec.seed, u * 2.0, 4)));
  }
  const dip = Math.exp(-Math.pow((x - spec.dipX) / spec.dipW, 2));
  h *= 1 - (1 - spec.dipKeep) * dip;
  // shoulders slope forward: the front of each range climbs out of the haze
  const profile = Math.pow(smoothstep(0, 0.7, u), 0.85);
  return -6 + (h + 6) * profile + 2.0 * fbm2(x * 0.05, u * 3 + spec.seed, 3);
}

function buildLayer(spec: LayerSpec): BufferGeometry {
  const nx = 300;
  const nz = 11;
  const x0 = -520;
  const x1 = 520;
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  let p = 0;
  for (let j = 0; j <= nz; j++) {
    const u = j / nz;
    for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx;
      pos[p++] = x;
      pos[p++] = layerHeight(spec, x, u);
      pos[p++] = spec.z - u * spec.span;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i;
      const b = a + 1;
      const c = a + nx + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const vert = /* glsl */ `
varying vec3 vWorld; varying vec3 vN;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = /* glsl */ `
varying vec3 vWorld; varying vec3 vN;
uniform float uHaze, uForest, uSnowLine;
uniform vec3 uRock;
${ATMO_HEADER}
void main(){
  vec3 N = normalize(vN);
  vec3 V = normalize(cameraPosition - vWorld);
  float y = vWorld.y;
  // strata + weathering give the flat planes some tooth
  float n1 = fbm(vWorld.xy * 0.045 + vWorld.z * 0.01);
  float n2 = fbm(vWorld.xz * 0.06 + 11.0);
  vec3 N2 = normalize(N + vec3(n1 - 0.5, 0.0, n2 - 0.5) * 0.9);
  vec3 rock = uRock * (0.7 + 0.6 * n1);
  rock = mix(rock, rock * vec3(1.12, 1.0, 0.9), smoothstep(0.4, 0.8, n2));
  vec3 forest = vec3(0.07, 0.11, 0.075) * (0.7 + 0.6 * n2);
  float treeLine = 18.0 + 30.0 * uForest + n1 * 14.0;
  float forestMask = uForest * (1.0 - smoothstep(treeLine - 14.0, treeLine, y)) * smoothstep(0.1, 0.5, N.y + 0.2);
  vec3 alb = mix(rock, forest, forestMask);
  float snow = smoothstep(uSnowLine - 6.0, uSnowLine + 10.0, y + (n1 - 0.5) * 18.0) * smoothstep(0.1, 0.55, N2.y + 0.15);
  alb = mix(alb, vec3(0.9, 0.93, 1.0), snow);
  float ndl = max(dot(N2, uLightDir), 0.0);
  float wrap = clamp(dot(N2, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
  vec3 hemi = mix(uHemiGround, uHemiSky, N2.y * 0.5 + 0.5);
  vec3 lit = alb * (uLightCol * (ndl * 0.8 + wrap * wrap * 0.2) + hemi * 0.8);
  // sun/moon rim along the crest: grazing normals catch light
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.5);
  lit += alb * uLightCol * rim * 0.9 * smoothstep(-0.2, 0.5, dot(normalize(vec3(N.x, 0.3, N.z)), uLightDir));
  lit += snow * uLightCol * ndl * 0.35;
  vec3 viewDir = normalize(vWorld - cameraPosition);
  vec3 sky = mix(atmoFogColor(viewDir), uMid * 0.9 + uHorizon * 0.2, 0.3 * (1.0 - uHaze));
  float base = exp(-max(y, 0.0) * 0.045) * 0.5; // valley mist pooled at the foot of each range
  float h = clamp(uHaze + (1.0 - uHaze) * base, 0.0, 1.0);
  vec3 col = mix(lit, sky, h);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createMountains(atmo: AtmosphereUniforms): Mesh[] {
  return LAYERS.map((spec, i) => {
    const mat = new ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        ...atmo,
        uHaze: { value: spec.haze },
        uForest: { value: spec.forest },
        uSnowLine: { value: spec.snowLine },
        uRock: { value: new Color(spec.rock) },
      },
    });
    const m = new Mesh(buildLayer(spec), mat);
    m.frustumCulled = false;
    m.renderOrder = -5 + i * 0; // depth-tested; order irrelevant
    m.name = `mountains-${i}`;
    return m;
  });
}

