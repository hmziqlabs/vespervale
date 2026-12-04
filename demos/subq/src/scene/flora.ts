import * as THREE from 'three';
import type { Environment } from '../environment';

function scatter(count: number, minX: number, maxX: number, minZ: number, maxZ: number) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    out.push(new THREE.Vector3(minX + Math.random() * (maxX - minX), 0, minZ + Math.random() * (maxZ - minZ)));
  }
  return out;
}

function bladeGeometry() {
  const pos: number[] = [];
  const idx: number[] = [];
  const segs = 4;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = 0.085 * (1 - t) + 0.012;
    const y = t * 0.9;
    const bend = t * t * 0.18;
    pos.push(-w, y, bend, w, y, bend);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function fernGeometry() {
  const pos: number[] = [];
  const idx: number[] = [];
  const stem = 7;
  for (let i = 0; i <= stem; i++) {
    const t = i / stem;
    const y = t * 1.1;
    const w = 0.02 * (1 - t) + 0.004;
    pos.push(-w, y, 0, w, y, 0);
  }
  for (let i = 0; i < stem; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  // leaflets
  for (let i = 1; i < stem; i++) {
    const t = i / stem;
    const y = t * 1.1;
    const len = 0.42 * Math.sin(t * Math.PI) + 0.05;
    const base = pos.length / 3;
    pos.push(0, y, 0, -len, y + len * 0.35, 0.02, 0, y + 0.09, 0.02);
    idx.push(base, base + 1, base + 2);
    const base2 = pos.length / 3;
    pos.push(0, y, 0, 0, y + 0.09, 0.02, len, y + len * 0.35, 0.02);
    idx.push(base2, base2 + 1, base2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function windMaterial(color: THREE.Color, strength: number, timeUniform: { value: number }) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float sway = sin(uTime * 1.3 + aPhase + position.y * 2.2) * ${strength.toFixed(3)};
         transformed.x += sway * position.y;
         transformed.z += cos(uTime * 0.9 + aPhase) * position.y * ${(strength * 0.5).toFixed(3)};`,
      );
  };
  return mat;
}

function instancePhases(count: number) {
  const arr = new Float32Array(count);
  for (let i = 0; i < count; i++) arr[i] = Math.random() * Math.PI * 2;
  return new THREE.InstancedBufferAttribute(arr, 1);
}

export interface Flora {
  group: THREE.Group;
  update: (env: Environment, time: number) => void;
  burst: () => void;
}

export function createFlora(): Flora {
  const group = new THREE.Group();
  const timeUniform = { value: 0 };
  const dummy = new THREE.Object3D();

  const grassMat = windMaterial(new THREE.Color(0x33402f), 0.16, timeUniform);
grassMat.emissive = new THREE.Color(0x1a2416);
grassMat.emissiveIntensity = 0.5;
  const grassGeo = bladeGeometry();
  const GRASS = 31000;
  grassGeo.setAttribute('aPhase', instancePhases(GRASS));
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, GRASS);
  const spots = scatter(21000, -70, 70, -170, 26).concat(scatter(10000, -400, 400, -520, -170));
  const grassColor = new THREE.Color();
  for (let i = 0; i < GRASS; i++) {
    const p = spots[i];
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.y = Math.random() * Math.PI;
    dummy.scale.set(0.55 + Math.random() * 0.9, 0.35 + Math.random() * 0.7, 1);
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
    const v = 0.7 + Math.random() * 0.6;
    grassColor.setRGB(v, v * 1.04, v * 0.9);
    grass.setColorAt(i, grassColor);
  }
  grass.instanceMatrix.needsUpdate = true;
  if (grass.instanceColor) grass.instanceColor.needsUpdate = true;
  group.add(grass);

  const fernMat = windMaterial(new THREE.Color(0x2c3a2c), 0.11, timeUniform);
fernMat.emissive = new THREE.Color(0x141c12);
fernMat.emissiveIntensity = 0.5;
  const fernGeo = fernGeometry();
  const FERN = 320;
  fernGeo.setAttribute('aPhase', instancePhases(FERN));
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, FERN);
  const fernSpots = scatter(FERN, -50, 50, -120, 20);
  for (let i = 0; i < FERN; i++) {
    const p = fernSpots[i];
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.y = Math.random() * Math.PI;
    const s = 0.7 + Math.random() * 1.1;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    ferns.setMatrixAt(i, dummy.matrix);
  }
  ferns.instanceMatrix.needsUpdate = true;
  group.add(ferns);

  // rocks
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rp = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(rp, i);
    const n = 0.72 + Math.sin(v.x * 3.1) * 0.12 + Math.cos(v.y * 4.3) * 0.1 + Math.sin(v.z * 5.2) * 0.08;
    v.multiplyScalar(n);
    rp.setXYZ(i, v.x, v.y, v.z);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.95, flatShading: true });
  const ROCK = 110;
  const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCK);
  const rockSpots = scatter(ROCK, -55, 55, -140, 22);
  for (let i = 0; i < ROCK; i++) {
    const p = rockSpots[i];
    const s = 0.4 + Math.random() * 1.8;
    dummy.position.set(p.x, -0.1, p.z);
    dummy.rotation.set(Math.random(), Math.random() * Math.PI, Math.random() * 0.4);
    dummy.scale.set(s, s * 0.7, s);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  group.add(rocks);

  // distant conifer silhouettes
  const pineGeo = new THREE.ConeGeometry(1, 1, 6, 1);
  pineGeo.translate(0, 0.5, 0);
  const pineMat = new THREE.MeshStandardMaterial({ color: 0x1d2a24, roughness: 1, flatShading: true });
  const PINE = 700;
  const pines = new THREE.InstancedMesh(pineGeo, pineMat, PINE);
  const pineSpots = scatter(PINE, -340, 340, -460, -120);
  for (let i = 0; i < PINE; i++) {
    const p = pineSpots[i];
    const h = 1.3 + Math.random() * 2.6;
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    dummy.scale.set(h * 0.3, h, h * 0.3);
    dummy.updateMatrix();
    pines.setMatrixAt(i, dummy.matrix);
  }
  pines.instanceMatrix.needsUpdate = true;
  group.add(pines);

  // fireflies
  const FIRE = 220;
  const fpos = new Float32Array(FIRE * 3);
  const seed = new Float32Array(FIRE * 3);
  const fs = scatter(FIRE, -40, 40, -90, 12);
  for (let i = 0; i < FIRE; i++) {
    fpos[i * 3] = fs[i].x;
    fpos[i * 3 + 1] = 0.6 + Math.random() * 5.5;
    fpos[i * 3 + 2] = fs[i].z;
    seed[i * 3] = Math.random();
    seed[i * 3 + 1] = Math.random();
    seed[i * 3 + 2] = Math.random();
  }
  const fireGeo = new THREE.BufferGeometry();
  fireGeo.setAttribute('position', new THREE.BufferAttribute(fpos, 3));
  fireGeo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
  const fireUniforms = {
    uTime: { value: 0 },
    uNight: { value: 1 },
    uBurst: { value: 0 },
    uColor: { value: new THREE.Color(0xffc46a) },
    uPixelRatio: { value: 1 },
  };
  const fireMat = new THREE.ShaderMaterial({
    uniforms: fireUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vGlow;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * 0.5 + aSeed.x * 12.0) * 1.4;
        p.y += sin(uTime * 0.7 + aSeed.y * 9.0) * 0.7;
        p.z += cos(uTime * 0.42 + aSeed.z * 11.0) * 1.2;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vGlow = 0.5 + 0.5 * sin(uTime * 2.2 + aSeed.x * 20.0);
        gl_PointSize = clamp((1.2 + vGlow * 2.0) * uPixelRatio * (34.0 / max(-mv.z, 1.0)), 1.0, 7.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uNight;
      uniform float uBurst;
      varying float vGlow;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = 1.0 - smoothstep(0.0, 0.5, d);
        a *= a;
        gl_FragColor = vec4(uColor * (1.2 + vGlow + uBurst * 1.5), a * uNight * (0.35 + vGlow * 0.65 + uBurst));
      }`,
  });
  const fireflies = new THREE.Points(fireGeo, fireMat);
  fireflies.frustumCulled = false;
  group.add(fireflies);

  return {
    group,
    update(env: Environment, time: number) {
      timeUniform.value = time;
      fireUniforms.uTime.value = time;
      fireUniforms.uBurst.value = Math.max(0, fireUniforms.uBurst.value - 0.012);
      fireUniforms.uNight.value = 0.15 + env.nightFactor * 0.85;
      fireUniforms.uColor.value.copy(env.colors.lantern);
      grassMat.color.copy(env.colors.grass);
      grassMat.emissive.copy(env.colors.grass).multiplyScalar(0.22 + env.dayFactor * 0.22);
      fernMat.color.copy(env.colors.grass).multiplyScalar(0.82);
      fernMat.emissive.copy(env.colors.grass).multiplyScalar(0.16 + env.dayFactor * 0.18);
      rockMat.color.copy(env.colors.ground).lerp(env.colors.mountain, 0.3).multiplyScalar(1.15);
      pineMat.color.copy(env.colors.mountain).multiplyScalar(0.5);
    },
    burst() {
      fireUniforms.uBurst.value = 1.4;
    },
  };
}
