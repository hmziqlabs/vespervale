import {
  BufferAttribute,
  BufferGeometry,
  Points,
  ShaderMaterial
} from 'three';
import { createBurstMaterial, createFireflyMaterial } from '../shaders/glow';
import { mulberry32 } from '../core/noise';
import { riverInfo, terrainHeight } from '../core/landscape';

export class Fireflies {
  readonly points: Points;
  readonly material: ShaderMaterial;

  constructor(count = 280) {
    const rng = mulberry32(0x1f17e5);
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const sizes = new Float32Array(count);
    const hues = new Float32Array(count);
    let placed = 0;
    let guard = 0;
    while (placed < count && guard++ < count * 12) {
      const z = 44 - rng() * 76;
      const x = -40 + rng() * 86;
      const info = riverInfo(x, z);
      if (info.distance < info.width * 0.5 + 0.4) continue;
      const y = terrainHeight(x, z) + 0.35 + rng() * 2.6;
      positions[placed * 3] = x;
      positions[placed * 3 + 1] = y;
      positions[placed * 3 + 2] = z;
      phases[placed] = rng();
      sizes[placed] = 0.14 + rng() * 0.2;
      hues[placed] = rng();
      placed++;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('aPhase', new BufferAttribute(phases, 1));
    geometry.setAttribute('aSize', new BufferAttribute(sizes, 1));
    geometry.setAttribute('aHue', new BufferAttribute(hues, 1));
    geometry.computeBoundingSphere();
    const material = createFireflyMaterial();
    const points = new Points(geometry, material);
    points.name = 'fireflies';
    points.frustumCulled = false;
    this.points = points;
    this.material = material;
  }

  update(time: number, opacity: number): void {
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uOpacity.value = opacity;
  }
}

export class FireflyBurst {
  readonly points: Points;
  readonly material: ShaderMaterial;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly count: number;
  private age = 10;
  private readonly duration = 4.0;
  private readonly rng = mulberry32(0xb17f);

  constructor(count = 110) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    geometry.computeBoundingSphere();
    const material = createBurstMaterial();
    this.material = material;
    const points = new Points(geometry, material);
    points.name = 'firefly-burst';
    points.frustumCulled = false;
    points.visible = false;
    this.points = points;
  }

  trigger(origin: { x: number; y: number; z: number }): void {
    this.age = 0;
    for (let i = 0; i < this.count; i++) {
      this.positions[i * 3] = origin.x + (this.rng() - 0.5) * 2.6;
      this.positions[i * 3 + 1] = origin.y + (this.rng() - 0.5) * 2.2;
      this.positions[i * 3 + 2] = origin.z + (this.rng() - 0.5) * 2.6;
      const theta = this.rng() * Math.PI * 2;
      const speed = 0.8 + this.rng() * 3.2;
      this.velocities[i * 3] = Math.cos(theta) * speed;
      this.velocities[i * 3 + 1] = 0.5 + this.rng() * 2.2;
      this.velocities[i * 3 + 2] = Math.sin(theta) * speed;
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.computeBoundingSphere();
    this.points.visible = true;
  }

  update(dt: number): void {
    if (this.age > this.duration) {
      this.points.visible = false;
      return;
    }
    this.age += dt;
    const drag = Math.pow(0.962, dt * 60);
    for (let i = 0; i < this.count; i++) {
      this.velocities[i * 3] *= drag;
      this.velocities[i * 3 + 1] = this.velocities[i * 3 + 1] * drag + 0.24 * dt;
      this.velocities[i * 3 + 2] *= drag;
      this.positions[i * 3] += this.velocities[i * 3] * dt;
      this.positions[i * 3 + 1] += this.velocities[i * 3 + 1] * dt;
      this.positions[i * 3 + 2] += this.velocities[i * 3 + 2] * dt;
    }
    this.points.geometry.getAttribute('position').needsUpdate = true;
    const life = Math.max(0, 1 - this.age / this.duration);
    this.material.uniforms.uOpacity.value = Math.pow(life, 1.4);
  }

  get isActive(): boolean {
    return this.age <= this.duration;
  }
}
