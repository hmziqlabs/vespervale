import * as THREE from 'three';
import type { Environment } from '../environment';

export interface Birds {
  mesh: THREE.InstancedMesh;
  update: (env: Environment, time: number, dt: number) => void;
  takeOff: () => void;
}

interface BirdState {
  radius: number;
  height: number;
  speed: number;
  phase: number;
  flapSpeed: number;
  flapPhase: number;
  startle: number;
}

const COUNT = 26;

export function createBirds(): Birds {
  // A bird silhouette: swept wings + a small body, built from triangles.
  const verts: number[] = [];
  const push = (x: number, y: number, z: number) => verts.push(x, y, z);
  // body
  push(0, 0, -0.34); push(0, 0.06, 0.18); push(0.05, 0, 0.12);
  push(0, 0, -0.34); push(-0.05, 0, 0.12); push(0, 0.06, 0.18);
  // left wing
  push(0, 0.02, 0.05); push(-0.62, 0.08, -0.1); push(-0.12, 0.02, -0.16);
  // right wing
  push(0, 0.02, 0.05); push(0.12, 0.02, -0.16); push(0.62, 0.08, -0.1);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.computeVertexNormals();

  const phases = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) phases[i] = Math.random() * Math.PI * 2;
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));

  const mat = new THREE.MeshBasicMaterial({
    color: 0x1a1a1e,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
    fog: true,
  });

  const timeUniform = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float flap = sin(uTime * 7.0 + aPhase) * 0.55 + 0.15;
         float wing = abs(position.x);
         transformed.y += wing * flap;
         transformed.z += wing * 0.08 * flap;`,
      );
  };

  const mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const birds: BirdState[] = [];
  for (let i = 0; i < COUNT; i++) {
    birds.push({
      radius: 8 + Math.random() * 20,
      height: 14 + Math.random() * 14,
      speed: 0.06 + Math.random() * 0.1,
      phase: Math.random() * Math.PI * 2,
      flapSpeed: 0.8 + Math.random() * 0.6,
      flapPhase: Math.random() * Math.PI * 2,
      startle: 0,
    });
  }

  const dummy = new THREE.Object3D();
  const target = new THREE.Vector3();
  const prev = new THREE.Vector3();

  return {
    mesh,
    update(env: Environment, time: number, dt: number) {
      timeUniform.value = time;
      const night = 1 - env.dayFactor;
      (mat as THREE.MeshBasicMaterial).color.copy(env.colors.mountain).lerp(new THREE.Color(0x0a0a0e), 0.45 + night * 0.3);
      for (let i = 0; i < COUNT; i++) {
        const b = birds[i];
        b.startle = Math.max(0, b.startle - dt * 0.45);
        const boost = b.startle;
        const a = b.phase + time * b.speed * (1 + boost * 2.5);
        const r = b.radius * (1 + boost * 0.5);
        target.set(
          Math.cos(a) * r,
          b.height + Math.sin(time * 0.4 + b.phase) * 1.4 + boost * 10,
          -24 + Math.sin(a) * r * 0.7,
        );
        prev.set(Math.cos(a - 0.05) * r, target.y, -24 + Math.sin(a - 0.05) * r * 0.7);
        dummy.position.copy(target);
        dummy.lookAt(prev);
        dummy.rotateY(Math.PI);
        const s = 1.4 + b.startle * 0.4;
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
    takeOff() {
      for (const b of birds) b.startle = 0.8 + Math.random() * 0.5;
    },
  };
}
