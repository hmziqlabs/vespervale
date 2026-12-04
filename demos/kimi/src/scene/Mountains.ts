import * as THREE from 'three';
import { fbm2, seededRandom } from './math';
import type { FrameContext, WorldModule } from './types';

interface RangeRecord {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  layer: number;
}

function ridgeHeight(x: number, layer: number): number {
  const seed = 11.7 + layer * 18.31;
  const broad = fbm2(x * 0.025 + seed, seed * 0.17, 5) * 10;
  const detail = fbm2(x * 0.085 - seed, seed * 0.31, 3) * 3.2;
  const crag = Math.abs(fbm2(x * 0.19 + seed, seed * 0.7, 3)) * 3.5;
  const peakA = Math.exp(-Math.pow((x + 38 - layer * 8) / 15, 2)) * (12 + layer * 2.5);
  const peakB = Math.exp(-Math.pow((x - 28 + layer * 5) / 19, 2)) * (9 + layer * 2.2);
  return (10 + layer * 3.2 + broad + detail + crag + peakA + peakB) * 0.58;
}

function createRangeGeometry(layer: number): THREE.BufferGeometry {
  const segments = 150;
  const width = 245 + layer * 25;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const random = seededRandom(700 + layer * 97);
  const z = -43 - layer * 23;
  for (let i = 0; i <= segments; i += 1) {
    const x = (i / segments - 0.5) * width;
    const top = ridgeHeight(x, layer);
    const toeZ = z + 4 + random() * 3;
    positions.push(x, -5, toeZ, x, top * 0.38, z + 2 + random() * 4, x, top, z + (random() - 0.5) * 2);
    const shade = 0.7 + random() * 0.28;
    colors.push(shade * 0.68, shade * 0.72, shade * 0.69, shade * 0.84, shade * 0.87, shade * 0.84, shade, shade, shade * 0.97);
    if (i < segments) {
      const a = i * 3;
      const b = (i + 1) * 3;
      indices.push(a, b, a + 1, b, b + 1, a + 1, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createSnowCap(x: number, layer: number): THREE.BufferGeometry {
  const z = -43 - layer * 23 + 2.2;
  const top = ridgeHeight(x, layer) + 0.06;
  const width = 2.7 + layer * 0.45;
  const positions = new Float32Array([
    x, top, z,
    x - width, top - 4.1 - layer * 0.35, z + 0.7,
    x - 0.5, top - 2.7, z + 1.25,
    x, top, z,
    x - 0.5, top - 2.7, z + 1.25,
    x + width * 0.8, top - 3.8, z + 0.5,
    x, top, z,
    x + width * 0.8, top - 3.8, z + 0.5,
    x + width * 1.25, top - 5.3, z + 0.8,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class Mountains implements WorldModule {
  private readonly ranges: RangeRecord[] = [];
  private readonly snowMaterial: THREE.MeshStandardMaterial;
  private readonly scratch = new THREE.Color();

  constructor(scene: THREE.Scene) {
    const bases = ['#43594f', '#5f7067', '#71817c', '#85928f', '#99a39f'];
    for (let layer = 4; layer >= 0; layer -= 1) {
      const material = new THREE.MeshStandardMaterial({
        color: bases[layer],
        vertexColors: true,
        roughness: 1,
        metalness: 0,
        flatShading: true,
        side: THREE.DoubleSide,
      });
      const range = new THREE.Mesh(createRangeGeometry(layer), material);
      range.receiveShadow = layer < 2;
      scene.add(range);
      this.ranges.push({ material, baseColor: new THREE.Color(bases[layer]), layer });
    }
    this.snowMaterial = new THREE.MeshStandardMaterial({ color: '#cbd0bf', roughness: 0.88, side: THREE.DoubleSide, fog: false });
    [[-40, 1], [27, 2], [-50, 3], [8, 4]].forEach(([x, layer]) => {
      scene.add(new THREE.Mesh(createSnowCap(x, layer), this.snowMaterial));
    });
  }

  update({ atmosphere }: FrameContext): void {
    for (const range of this.ranges) {
      const distanceFade = 0.24 + range.layer * 0.14;
      this.scratch.copy(range.baseColor).multiplyScalar(0.2 + atmosphere.day * 0.8);
      this.scratch.lerp(atmosphere.fogColor, distanceFade + atmosphere.dusk * 0.08);
      range.material.color.copy(this.scratch);
      range.material.emissive.copy(atmosphere.fogColor).multiplyScalar(0.035 + range.layer * 0.024);
    }
    this.snowMaterial.color.set('#cbd0bf').multiplyScalar(0.25 + atmosphere.day * 0.75);
    this.snowMaterial.emissive.set('#aebfc0').multiplyScalar(0.14 + atmosphere.night * 0.06);
  }
}
