import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { ATMO_HEADER, AtmosphereUniforms } from './atmosphere';
import { RIVER_ROCKS, TREE_POS, WORLD, riverHalfWidth, riverX, terrainHeight } from './layout';
import { EnvState } from './environment';
import { TREE_SCALE } from './tree';

const ACROSS = 14;
const MAX_LANTERNS = 10;

const vert = /* glsl */ `
varying vec3 vWorld; varying float vAcross;
attribute float aAcross;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz; vAcross = aAcross;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = /* glsl */ `
varying vec3 vWorld; varying float vAcross;
uniform vec3 uRocks[6];
uniform vec3 uLant[${MAX_LANTERNS}];
uniform vec4 uCanopy; uniform vec4 uTrunk;
uniform float uLanternOn;
${ATMO_HEADER}

float ripple(vec2 p, float t){
  float h = 0.0;
  h += vnoise(p * vec2(1.7, 0.8) + vec2(0.0, t * 0.9)) * 0.5;
  h += vnoise(p * vec2(4.1, 2.0) + vec2(t * 0.25, t * 1.6)) * 0.28;
  h += vnoise(p * vec2(9.3, 5.0) - vec2(t * 0.4, t * 2.4)) * 0.14;
  h += vnoise(p * vec2(19.0, 9.0) + vec2(t * 0.3, t * 3.4)) * 0.07;
  return h;
}

float sphereHit(vec3 o, vec3 d, vec3 c, float r){
  vec3 oc = c - o;
  float t = dot(oc, d);
  float dist = length(oc - d * t);
  return step(0.0, t) * (1.0 - smoothstep(r * 0.78, r * 1.06, dist));
}

void main(){
  vec3 toCam = cameraPosition - vWorld;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vWorld.xz;
  float amp = 1.0 / (1.0 + dist * 0.012);
  float e = 0.06;
  float h0 = ripple(p, uTime);
  float hx = ripple(p + vec2(e, 0.0), uTime);
  float hz = ripple(p + vec2(0.0, e), uTime);
  vec3 N = normalize(vec3(-(hx - h0) / e * 0.11 * amp, 1.0, -(hz - h0) / e * 0.11 * amp));
  // slow current bending the surface toward the banks
  N = normalize(N + vec3(sin(vWorld.z * 0.07 + uTime * 0.2) * 0.012, 0.0, 0.0));

  vec3 R = reflect(-V, N);
  R.y = max(R.y, 0.02);
  R = normalize(R);
  vec3 sky = skyBase(R);
  sky += vec3(1.0) * 0.0;

  // dark reflected mass of the tree + warm lantern streaks
  float treeHit = max(sphereHit(vWorld, R, uCanopy.xyz, uCanopy.w), sphereHit(vWorld, R, uTrunk.xyz, uTrunk.w));
  vec3 treeCol = uLeafShade * 0.8 + sky * 0.06;
  vec3 refl = mix(sky * 0.78, treeCol, treeHit * 0.88);
  vec3 lant = vec3(0.0);
  for (int i = 0; i < ${MAX_LANTERNS}; i++){
    vec3 P = uLant[i];
    float t = dot(P - vWorld, R);
    float d = length(P - (vWorld + R * t));
    lant += step(0.0, t) * exp(-d * d * 0.5);
  }
  refl += vec3(1.0, 0.55, 0.2) * lant * uLanternOn * 0.55;

  float F = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  F = clamp(F * 1.05, 0.0, 1.0);

  // depth tint: teal shallows by the banks, ink in the channel
  float edge = abs(vAcross);
  float shallow = smoothstep(0.35, 1.0, edge);
  vec3 skyAmb = uHemiSky;
  vec3 deep = vec3(0.012, 0.03, 0.04) + skyAmb * 0.03;
  vec3 shal = vec3(0.07, 0.14, 0.11) * (0.35 + 0.65 * length(skyAmb)) + skyAmb * 0.05;
  vec3 body = mix(deep, shal, shallow);

  vec3 col = mix(body, refl, F);

  // glitter path: sun by day, moon by night
  float sunW = uSunAmt * smoothstep(-0.06, 0.1, uSunDir.y);
  float sd = max(dot(R, uSunDir), 0.0);
  float md = max(dot(R, uMoonDir), 0.0);
  vec3 sunC = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.6, 0.3), 1.0 - smoothstep(0.0, 0.4, uSunDir.y));
  vec3 glit = sunC * (pow(sd, 700.0) * 8.0 + pow(sd, 90.0) * 0.5 + pow(sd, 14.0) * 0.08) * sunW;
  glit += vec3(0.6, 0.75, 1.0) * (pow(md, 900.0) * 9.0 + pow(md, 120.0) * 0.55 + pow(md, 18.0) * 0.1) * uMoonAmt;
  col += glit * (0.35 + 0.65 * F);

  // foam: banks and rocks
  float fn = fbm(p * vec2(2.4, 1.5) + vec2(0.0, uTime * 0.35));
  float fnb = vnoise(p * vec2(9.0, 6.0) + uTime * 0.4);
  float foam = smoothstep(0.86, 1.02, edge) * smoothstep(0.32, 0.62, fn + fnb * 0.25);
  for (int i = 0; i < 6; i++){
    float d = length(p - uRocks[i].xy) - uRocks[i].z;
    float ring = smoothstep(1.1, 0.0, d) * smoothstep(0.25, 0.7, fn + 0.3 * fnb + 0.25 * (1.0 - d));
    foam = max(foam, ring);
  }
  vec3 foamCol = (vec3(0.78, 0.84, 0.82) * (0.25 + 0.75 * length(skyAmb)) + uSunGlow * uGlowAmt * 0.12 * uSunAmt);
  col = mix(col, foamCol, clamp(foam, 0.0, 1.0) * 0.8);

  col = applyAtmo(col, vWorld);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface RiverHandle {
  mesh: Mesh;
  setLanterns(worldPositions: Vector3[]): void;
  update(env: EnvState): void;
}

export function createRiver(atmo: AtmosphereUniforms): RiverHandle {
  const zs: number[] = [];
  for (let z: number = WORLD.riverStartZ; z > WORLD.riverEndZ; z -= z > 10 ? 1.2 : z > -40 ? 2 : 3) zs.push(z);
  zs.push(WORLD.riverEndZ);
  const nz = zs.length;
  const pos = new Float32Array(nz * (ACROSS + 1) * 3);
  const across = new Float32Array(nz * (ACROSS + 1));
  let p = 0;
  let a = 0;
  for (const z of zs) {
    const cx = riverX(z);
    const w = riverHalfWidth(z) * 1.18;
    for (let i = 0; i <= ACROSS; i++) {
      const u = (i / ACROSS) * 2 - 1;
      pos[p++] = cx + u * w;
      pos[p++] = -0.04;
      pos[p++] = z;
      across[a++] = u * 1.18;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < ACROSS; i++) {
      const q = j * (ACROSS + 1) + i;
      idx.push(q, q + 1, q + ACROSS + 1, q + 1, q + ACROSS + 2, q + ACROSS + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aAcross', new BufferAttribute(across, 1));
  g.setIndex(idx);

  const gy = terrainHeight(TREE_POS.x, TREE_POS.z);
  const lant = Array.from({ length: MAX_LANTERNS }, () => new Vector3(0, -50, 0));
  const mat = new ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      ...atmo,
      uRocks: { value: RIVER_ROCKS.map(([x, z, r]) => new Vector3(x, z, r)) },
      uLant: { value: lant },
      uCanopy: { value: new Vector4(TREE_POS.x + 1.5, gy + 13.2 * TREE_SCALE, TREE_POS.z, 9.4) },
      uTrunk: { value: new Vector4(TREE_POS.x, gy + 3.8, TREE_POS.z, 3.4) },
      uLanternOn: { value: 0 },
      uLeafShade: atmo.uLeafShade,
    },
  });
  const mesh = new Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.name = 'river';
  return {
    mesh,
    setLanterns(ps) {
      for (let i = 0; i < MAX_LANTERNS; i++) {
        if (ps[i]) lant[i].copy(ps[i]);
        else lant[i].set(0, -80, 0);
      }
    },
    update(env) {
      mat.uniforms.uLanternOn.value = env.lanterns;
    },
  };
}
