import * as THREE from 'three';
import { seededRandom, terrainHeight } from './math';
import { fireflyFragmentShader, fireflyVertexShader } from '../shaders/particles';
import type { FrameContext, Quality, WorldModule } from './types';

function makeMaterial(pixelRatio: number, isBurst: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: fireflyVertexShader,
    fragmentShader: fireflyFragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uBurstAge: { value: 100 },
      uIsBurst: { value: isBurst ? 1 : 0 },
      uOpacity: { value: 0 },
    },
  });
}

export class Fireflies implements WorldModule {
  private readonly ambient: THREE.Points;
  private readonly burst: THREE.Points;
  private readonly ambientMaterial: THREE.ShaderMaterial;
  private readonly burstMaterial: THREE.ShaderMaterial;
  private burstStarted = -100;
  private elapsed = 0;

  constructor(scene: THREE.Scene, pixelRatio: number) {
    const random = seededRandom(17389);
    const positions = new Float32Array(230 * 3);
    const seeds = new Float32Array(230);
    const sizes = new Float32Array(230);
    for (let i = 0; i < 230; i += 1) {
      const x = (random() - 0.5) * 53;
      const z = random() * 54 - 18;
      positions[i * 3] = x;
      positions[i * 3 + 1] = terrainHeight(x, z) + 0.55 + random() * 2.6;
      positions[i * 3 + 2] = z;
      seeds[i] = random();
      sizes[i] = 1.4 + random() * 2.8;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    this.ambientMaterial = makeMaterial(pixelRatio, false);
    this.ambient = new THREE.Points(geometry, this.ambientMaterial);
    this.ambient.frustumCulled = false;
    this.ambient.renderOrder = 8;
    scene.add(this.ambient);

    const burstPositions = new Float32Array(96 * 3);
    const burstSeeds = new Float32Array(96);
    const burstSizes = new Float32Array(96);
    for (let i = 0; i < 96; i += 1) {
      burstPositions[i * 3] = -9 + (random() - 0.5) * 2.3;
      burstPositions[i * 3 + 1] = 2.4 + random() * 3.4;
      burstPositions[i * 3 + 2] = -0.8 + (random() - 0.5) * 2;
      burstSeeds[i] = random();
      burstSizes[i] = 2.4 + random() * 3.2;
    }
    const burstGeometry = new THREE.BufferGeometry();
    burstGeometry.setAttribute('position', new THREE.BufferAttribute(burstPositions, 3));
    burstGeometry.setAttribute('aSeed', new THREE.BufferAttribute(burstSeeds, 1));
    burstGeometry.setAttribute('aSize', new THREE.BufferAttribute(burstSizes, 1));
    this.burstMaterial = makeMaterial(pixelRatio, true);
    this.burst = new THREE.Points(burstGeometry, this.burstMaterial);
    this.burst.frustumCulled = false;
    this.burst.renderOrder = 9;
    scene.add(this.burst);
  }

  trigger(): void {
    this.burstStarted = this.elapsed;
  }

  setQuality(quality: Quality): void {
    this.ambient.geometry.setDrawRange(0, quality === 'low' ? 130 : 230);
  }

  update({ elapsed, atmosphere, pixelRatio, reducedMotion }: FrameContext): void {
    this.elapsed = elapsed;
    const motionTime = elapsed * (reducedMotion ? 0.18 : 1);
    this.ambientMaterial.uniforms.uTime.value = motionTime;
    this.ambientMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.ambientMaterial.uniforms.uOpacity.value = Math.min(1, atmosphere.night * 0.92 + atmosphere.dusk * 0.22);
    const age = elapsed - this.burstStarted;
    this.burstMaterial.uniforms.uTime.value = motionTime;
    this.burstMaterial.uniforms.uBurstAge.value = age;
    this.burstMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.burstMaterial.uniforms.uOpacity.value = age < 5 ? 1 : 0;
  }
}
