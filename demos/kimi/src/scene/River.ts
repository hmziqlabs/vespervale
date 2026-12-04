import * as THREE from 'three';
import { riverCenter, riverHalfWidth } from './math';
import { waterFragmentShader, waterVertexShader } from '../shaders/water';
import type { FrameContext, WorldModule } from './types';

export class River implements WorldModule {
  private readonly material: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const lengthSegments = 170;
    const widthSegments = 10;
    const positions: number[] = [];
    const uvs: number[] = [];
    const edges: number[] = [];
    const indices: number[] = [];
    for (let row = 0; row <= lengthSegments; row += 1) {
      const v = row / lengthSegments;
      const z = 39 - v * 116;
      const center = riverCenter(z);
      const halfWidth = riverHalfWidth(z);
      for (let column = 0; column <= widthSegments; column += 1) {
        const u = column / widthSegments;
        const edge = u * 2 - 1;
        positions.push(center + edge * halfWidth, 0.045, z);
        uvs.push(u, v);
        edges.push(edge);
        if (row < lengthSegments && column < widthSegments) {
          const a = row * (widthSegments + 1) + column;
          const b = a + widthSegments + 1;
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setAttribute('aEdge', new THREE.Float32BufferAttribute(edges, 1));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    this.material = new THREE.ShaderMaterial({
      vertexShader: waterVertexShader,
      fragmentShader: waterFragmentShader,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uDay: { value: 1 },
        uNight: { value: 0 },
        uDusk: { value: 0 },
        uWaterColor: { value: new THREE.Color() },
        uSkyColor: { value: new THREE.Color() },
        uLightColor: { value: new THREE.Color() },
        uLightDirection: { value: new THREE.Vector3() },
        uFogColor: { value: new THREE.Color() },
      },
    });
    const river = new THREE.Mesh(geometry, this.material);
    river.receiveShadow = true;
    river.renderOrder = 1;
    scene.add(river);
  }

  update({ elapsed, atmosphere }: FrameContext): void {
    const uniforms = this.material.uniforms;
    uniforms.uTime.value = elapsed;
    uniforms.uDay.value = atmosphere.day;
    uniforms.uNight.value = atmosphere.night;
    uniforms.uDusk.value = atmosphere.dusk;
    uniforms.uWaterColor.value.copy(atmosphere.waterColor);
    uniforms.uSkyColor.value.copy(atmosphere.skyHorizon).lerp(atmosphere.waterColor, 0.58);
    uniforms.uLightColor.value.copy(atmosphere.lightColor);
    uniforms.uLightDirection.value.copy(atmosphere.lightDirection);
    uniforms.uFogColor.value.copy(atmosphere.fogColor);
  }
}
