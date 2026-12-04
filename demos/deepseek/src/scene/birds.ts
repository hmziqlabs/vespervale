import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  InstancedMesh,
  Object3D,
  ShaderMaterial,
  Vector3
} from 'three';
import { createBirdMaterial } from '../shaders/birds';
import { TREE_POSITION } from '../core/landscape';

const COUNT = 26;

export class BirdFlock {
  readonly mesh: InstancedMesh;
  readonly material: ShaderMaterial;
  private readonly dummy = new Object3D();
  private readonly leader = new Vector3();
  private readonly tangent = new Vector3();
  private readonly side = new Vector3();
  private startle = 0;

  constructor() {
    const geometry = buildBirdGeometry();
    const material = createBirdMaterial();
    this.material = material;
    const mesh = new InstancedMesh(geometry, material, COUNT);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.name = 'birds';
    mesh.count = COUNT;
    this.mesh = mesh;
    for (let i = 0; i < COUNT; i++) {
      this.dummy.position.set(0, 10, 0);
      this.dummy.scale.setScalar(0.7);
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }
  }

  startleBurst(): void {
    this.startle = 1;
  }

  update(time: number, dt: number, night: number): void {
    this.startle = Math.max(0, this.startle - dt * 0.42);
    const burst = this.startle;
    const spread = 1 + burst * 2.2;
    const a = time * 0.095 - 1.38;
    const cx = 0;
    const cz = -10;
    this.leader.set(
      cx + Math.cos(a) * 20,
      20.5 + Math.sin(a * 2.0) * 2.4 + Math.cos(a * 3.0) * 0.9 + burst * 3.2,
      cz + Math.sin(a) * 15
    );
    this.tangent.set(-Math.sin(a) * 20, Math.cos(a * 2.0) * 4.8, Math.cos(a) * 15).normalize();
    this.side.set(this.tangent.z, 0, -this.tangent.x).normalize();
    const heading = Math.atan2(this.tangent.x, this.tangent.z);
    const bank = -Math.cos(a) * 0.42;

    const visible = Math.round(COUNT - night * 12);
    this.mesh.count = Math.max(12, Math.min(COUNT, visible));

    for (let i = 0; i < COUNT; i++) {
      if (i >= 24) {
        // two close passes around the crown, on a different rhythm
        const b = time * 0.22 + (i === 24 ? 0.4 : 2.9);
        const px = TREE_POSITION.x + Math.cos(b) * 13.5;
        const pz = TREE_POSITION.z + 2 + Math.sin(b) * 11;
        const py = 9.6 + Math.sin(b * 2.2) * 1.6;
        this.dummy.position.set(px, py, pz);
        const dirx = -Math.sin(b) * 13.5;
        const dirz = Math.cos(b) * 11;
        this.dummy.rotation.set(0, Math.atan2(dirx, dirz), Math.cos(b) * 0.55, 'YXZ');
        this.dummy.scale.setScalar(1.15 + burst * 0.1);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const row = Math.floor(i / 2) + 1;
      const side = i === 0 ? 0 : i % 2 === 0 ? 1 : -1;
      const lag = row * 1.05 * spread;
      const lateral = side * row * 0.56 * spread;
      const flutter = Math.sin(time * 1.6 + i * 2.1) * 0.18;
      const px = this.leader.x - this.tangent.x * lag + this.side.x * lateral;
      const py = this.leader.y - this.tangent.y * lag + flutter + row * 0.08;
      const pz = this.leader.z - this.tangent.z * lag + this.side.z * lateral;
      this.dummy.position.set(px, py, pz);
      this.dummy.rotation.set(
        Math.sin(time * 0.9 + i) * 0.04,
        heading + side * 0.03,
        bank + Math.sin(time * 0.7 + i * 1.7) * 0.05,
        'YXZ'
      );
      const scale = (0.82 + (i % 5) * 0.04) * (1 + burst * 0.06);
      this.dummy.scale.setScalar(scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uOpacity.value = 1 - night * 0.28;
  }
}

function buildBirdGeometry(): BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const push = (x: number, y: number, z: number): number => {
    positions.push(x, y, z);
    return positions.length / 3 - 1;
  };

  // body
  const b0 = push(0, 0, 0.36);
  const b1 = push(-0.065, 0.015, 0.05);
  const b2 = push(0, 0.035, -0.34);
  const b3 = push(0.065, 0.015, 0.05);
  indices.push(b0, b1, b2, b0, b2, b3);

  // wings — mirrored pairs, tapered
  const w0 = push(0, 0, 0.17);
  const w1 = push(-0.88, 0.015, 0.04);
  const w2 = push(-0.62, 0.0, -0.19);
  const w3 = push(0, 0.0, -0.2);
  indices.push(w0, w1, w2, w0, w2, w3);

  const v0 = push(0, 0.002, 0.17);
  const v1 = push(0.88, 0.015, 0.04);
  const v2 = push(0.62, 0.0, -0.19);
  const v3 = push(0, 0.0, -0.2);
  indices.push(v0, v2, v1, v0, v3, v2);

  // tail
  const t0 = push(0, 0.005, -0.28);
  const t1 = push(-0.17, 0.0, -0.58);
  const t2 = push(0.17, 0.0, -0.58);
  indices.push(t0, t1, t2);

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
