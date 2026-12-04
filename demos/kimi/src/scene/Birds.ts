import * as THREE from 'three';
import { seededRandom } from './math';
import type { FrameContext, WorldModule } from './types';

function createBirdGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array([
    0, 0.03, 0.36, -0.07, 0, -0.2, 0.07, 0, -0.2,
    0, 0.03, 0.36, 0.07, 0, -0.2, 0, -0.035, -0.34,
    0, 0, 0.15, -0.42, 0.015, 0.02, -0.22, 0, -0.18,
    -0.42, 0.015, 0.02, -0.78, 0, -0.17, -0.22, 0, -0.18,
    0, 0, 0.15, 0.22, 0, -0.18, 0.42, 0.015, 0.02,
    0.42, 0.015, 0.02, 0.22, 0, -0.18, 0.78, 0, -0.17,
  ]);
  const wing = new Float32Array([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aWing', new THREE.BufferAttribute(wing, 1));
  return geometry;
}

export class Birds implements WorldModule {
  private readonly birds: THREE.InstancedMesh;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly timeUniform = { value: 0 };
  private readonly burstUniform = { value: 0 };
  private readonly phases: number[] = [];
  private takeoffStarted = -100;
  private elapsed = 0;
  private readonly count = 24;

  constructor(scene: THREE.Scene) {
    const geometry = createBirdGeometry();
    const random = seededRandom(7721);
    const phases = new Float32Array(this.count);
    for (let i = 0; i < this.count; i += 1) {
      phases[i] = random() * Math.PI * 2;
      this.phases.push(phases[i]);
    }
    geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(phases, 1));
    this.material = new THREE.MeshBasicMaterial({ color: '#172426', side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
    this.material.onBeforeCompile = (shader) => {
      shader.uniforms.uBirdTime = this.timeUniform;
      shader.uniforms.uBirdBurst = this.burstUniform;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWing;\nattribute float aPhase;\nuniform float uBirdTime;\nuniform float uBirdBurst;');
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        float flap = sin(uBirdTime * (4.2 + uBirdBurst * 5.0) + aPhase);
        transformed.y += abs(position.x) * flap * 0.58 * aWing;
        transformed.z += abs(position.x) * abs(flap) * 0.08 * aWing;
      `);
    };
    this.material.customProgramCacheKey = () => 'vesper-birds-v1';
    this.birds = new THREE.InstancedMesh(geometry, this.material, this.count);
    this.birds.frustumCulled = false;
    this.birds.renderOrder = 2;
    scene.add(this.birds);
  }

  takeoff(): void {
    this.takeoffStarted = this.elapsed;
  }

  update({ elapsed, atmosphere, reducedMotion }: FrameContext): void {
    this.elapsed = elapsed;
    const motionTime = elapsed * (reducedMotion ? 0.2 : 1);
    const burstAge = elapsed - this.takeoffStarted;
    const burst = burstAge >= 0 && burstAge < 5 ? 1 - burstAge / 5 : 0;
    this.timeUniform.value = motionTime;
    this.burstUniform.value = burst;
    this.material.opacity = 0.28 + atmosphere.day * 0.72;
    for (let i = 0; i < this.count; i += 1) {
      let x: number;
      let y: number;
      let z: number;
      let scale: number;
      if (i < 2) {
        x = 8 + Math.sin(motionTime * 0.12 + i * 2.8) * 20;
        y = 11.5 + Math.sin(motionTime * 0.28 + i) * 1.1;
        z = -5 - i * 5 + Math.cos(motionTime * 0.1) * 4;
        scale = 0.7 + i * 0.12;
      } else {
        const rank = Math.ceil((i - 1) / 2);
        const side = (i - 1) % 2 === 0 ? -1 : 1;
        const travel = ((motionTime * 0.72 + 55) % 110) - 55;
        x = travel + side * rank * 0.74;
        z = -29 + Math.sin((x + motionTime) * 0.042) * 8 + rank * 0.68;
        y = 17.5 + Math.sin(x * 0.055) * 2.1 + rank * 0.22 + Math.sin(motionTime * 0.4 + this.phases[i]) * 0.25;
        scale = 0.4 + (i % 4) * 0.045;
        if (i > 8) scale *= 1 - atmosphere.night * 0.82;
      }
      if (burst > 0) {
        y += burst * (2 + (i % 5) * 0.8);
        x += Math.sin(this.phases[i]) * burst * 5;
        z += Math.cos(this.phases[i]) * burst * 3;
      }
      this.dummy.position.set(x, y, z);
      this.dummy.rotation.set(0, Math.PI / 2 + Math.sin(motionTime * 0.08) * 0.25, Math.sin(motionTime * 0.18 + i * 0.2) * 0.22);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.birds.setMatrixAt(i, this.dummy.matrix);
    }
    this.birds.instanceMatrix.needsUpdate = true;
  }
}
