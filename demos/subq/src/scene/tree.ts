import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Environment } from '../environment';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const UP = new THREE.Vector3(0, 1, 0);

export interface Tree {
  group: THREE.Group;
  collider: THREE.Mesh;
  update: (env: Environment, time: number) => void;
  burst: () => void;
}

export function createTree(): Tree {
  const group = new THREE.Group();
  const rand = rng(1337);
  const geos: THREE.BufferGeometry[] = [];
  const tips: THREE.Vector3[] = [];

  const addSegment = (start: THREE.Vector3, end: THREE.Vector3, r0: number, r1: number) => {
    const dir = end.clone().sub(start);
    const len = dir.length();
    if (len < 0.01) return;
    const g = new THREE.CylinderGeometry(r1, r0, len, 7, 1, false);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.clone().normalize());
    const m = new THREE.Matrix4().compose(start.clone().addScaledVector(dir, 0.5), q, new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(m);
    geos.push(g);
  };

  const grow = (start: THREE.Vector3, dir: THREE.Vector3, length: number, radius: number, depth: number) => {
    const end = start.clone().addScaledVector(dir, length);
    addSegment(start, end, radius, radius * 0.56);
    if (depth <= 0) {
      tips.push(end.clone());
      return;
    }
    const count = depth >= 3 ? 2 : 3;
    for (let i = 0; i < count; i++) {
      const nd = dir.clone();
      const axis = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize();
      const angle = 0.35 + rand() * 0.6;
      nd.applyAxisAngle(axis, angle);
      nd.y += 0.12 + rand() * 0.2;
      nd.normalize();
      grow(end, nd, length * (0.74 + rand() * 0.14), radius * 0.55, depth - 1);
    }
  };

  // trunk
  grow(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.05, 1, 0.02).normalize(), 6.4, 1.05, 5);
  // roots
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand() * 0.5;
    const dir = new THREE.Vector3(Math.cos(a), -0.25 - rand() * 0.25, Math.sin(a)).normalize();
    grow(new THREE.Vector3(0, 0.5, 0), dir, 2.6 + rand(), 0.55, 2);
  }

  const barkGeo = mergeGeometries(geos, false);
  if (barkGeo) barkGeo.computeVertexNormals();
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x2a211c, roughness: 0.95, metalness: 0, flatShading: true });
  const bark = new THREE.Mesh(barkGeo ?? new THREE.BufferGeometry(), barkMat);
  bark.castShadow = true;
  bark.receiveShadow = true;
  group.add(bark);

  // hollow cavity
  const hollowMat = new THREE.MeshBasicMaterial({ color: 0x090605 });
  const hollow = new THREE.Mesh(new THREE.CircleGeometry(0.66, 32), hollowMat);
  hollow.position.set(0, 6.2, 0.72);
  hollow.rotation.x = -0.12;
  group.add(hollow);

  const rimMat = new THREE.MeshBasicMaterial({ color: 0xffb46a, transparent: true, opacity: 0.9 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.045, 16, 56), rimMat);
  rim.position.copy(hollow.position);
  rim.rotation.x = -0.12;
  group.add(rim);

  const innerUniforms = {
    uColor: { value: new THREE.Color(0xffb46a) },
    uIntensity: { value: 1 },
  };
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 32),
    new THREE.ShaderMaterial({
      uniforms: innerUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec2 vUv; uniform vec3 uColor; uniform float uIntensity;
        void main(){ float d = length(vUv - 0.5) * 2.0;
          float halo = pow(max(1.0 - d, 0.0), 2.2) * 0.9;
          float ring = (1.0 - smoothstep(0.6, 1.0, d)) * smoothstep(0.35, 0.85, d) * 0.45;
          float core = (1.0 - smoothstep(0.0, 0.5, d)) * 0.45;
          float a = ring + core + halo;
          gl_FragColor = vec4(uColor * (1.1 + uIntensity), a * uIntensity); }`,
    }),
  );
  inner.position.set(0, 6.2, 0.74);
  inner.rotation.x = -0.12;
  group.add(inner);

  const hollowLight = new THREE.PointLight(0xffb46a, 6, 16, 2);
  hollowLight.position.set(0, 6.3, 1.6);
  group.add(hollowLight);

  // lanterns from branch tips
  const chosen = tips.sort(() => rand() - 0.5).slice(0, 16);
  const lanternGeo = new THREE.IcosahedronGeometry(0.2, 0);
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffc07a });
  const lanterns = new THREE.InstancedMesh(lanternGeo, lanternMat, chosen.length);
  const dummy = new THREE.Object3D();
  chosen.forEach((p, i) => {
    dummy.position.copy(p);
    dummy.position.y -= 0.15;
    dummy.updateMatrix();
    lanterns.setMatrixAt(i, dummy.matrix);
  });
  lanterns.instanceMatrix.needsUpdate = true;
  group.add(lanterns);

  const glowGeo = new THREE.BufferGeometry();
  const gpos = new Float32Array(chosen.length * 3);
  chosen.forEach((p, i) => {
    gpos[i * 3] = p.x;
    gpos[i * 3 + 1] = p.y - 0.15;
    gpos[i * 3 + 2] = p.z;
  });
  glowGeo.setAttribute('position', new THREE.BufferAttribute(gpos, 3));
  const glowUniforms = {
    uColor: { value: new THREE.Color(0xffb46a) },
    uNight: { value: 1 },
    uBurst: { value: 0 },
    uPixelRatio: { value: 1 },
  };
  const glowMat = new THREE.ShaderMaterial({
    uniforms: glowUniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uPixelRatio; varying float vFade;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(9.0 * uPixelRatio * (18.0 / max(-mv.z, 1.0)), 1.0, 9.0);
        vFade = clamp(40.0 / max(-mv.z, 1.0), 0.2, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uNight; varying float vFade;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c);
        float a = 1.0 - smoothstep(0.0, 0.5, d); a *= a;
        gl_FragColor = vec4(uColor, a * uNight * vFade * 0.8); }`,
  });
  const glows = new THREE.Points(glowGeo, glowMat);
  glows.frustumCulled = false;
  group.add(glows);

  // sparse canopy clusters at the branch tips
  const leafGeo = new THREE.IcosahedronGeometry(0.34, 0);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1c2a20, roughness: 0.9, flatShading: true });
  const leafCount = Math.min(tips.length, 110);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafCount);
  for (let i = 0; i < leafCount; i++) {
    const p = tips[i];
    dummy.position.copy(p);
    dummy.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    const sc = 0.45 + rand() * 0.75;
    dummy.scale.set(sc, sc * 0.5, sc);
    dummy.updateMatrix();
    leaves.setMatrixAt(i, dummy.matrix);
  }
  leaves.instanceMatrix.needsUpdate = true;
  leaves.castShadow = true;
  group.add(leaves);

  const collider = new THREE.Mesh(
    new THREE.CylinderGeometry(3.2, 4.2, 14, 8),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  collider.position.set(0, 6, 0);
  group.add(collider);

  return {
    group,
    collider,
    update(env: Environment, time: number) {
      const night = env.nightFactor;
      const pulse = 0.82 + Math.sin(time * 1.6) * 0.12;
      const glow = 0.08 + night * 1.05;
      rimMat.color.copy(env.colors.lantern).multiplyScalar(0.18 + glow * 0.75);
      lanternMat.color.copy(env.colors.lantern).multiplyScalar(0.06 + glow * 0.95);
      innerUniforms.uColor.value.copy(env.colors.lantern);
      innerUniforms.uIntensity.value = glow * pulse;
      glowUniforms.uColor.value.copy(env.colors.lantern);
      glowUniforms.uNight.value = 0.2 + night * 0.8;
      hollowLight.color.copy(env.colors.lantern);
      hollowLight.intensity = 0.4 + night * 5.0;
      barkMat.color.copy(env.colors.ground).multiplyScalar(0.75).add(new THREE.Color(0x1a1210));
      leafMat.color.copy(env.colors.grass).multiplyScalar(0.34);
    },
    burst() {
      glowUniforms.uBurst.value = 1;
    },
  };
}
