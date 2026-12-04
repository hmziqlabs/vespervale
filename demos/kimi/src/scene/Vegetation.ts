import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { riverCenter, riverHalfWidth, seededRandom, terrainHeight } from './math';
import type { FrameContext, Quality, WorldModule } from './types';

function addWind(material: THREE.MeshStandardMaterial, uniform: { value: number }, cacheKey: string): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uniform;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWindTime;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        float windPhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.29;
        float bend = sin(uWindTime * 1.05 + windPhase) * 0.12 + sin(uWindTime * 0.47 + windPhase * 1.8) * 0.07;
        transformed.x += bend * position.y * position.y;
        transformed.z += bend * 0.4 * position.y;
      #endif
    `);
  };
  material.customProgramCacheKey = () => cacheKey;
}

function createGrassGeometry(): THREE.BufferGeometry {
  const blade = new THREE.PlaneGeometry(0.13, 1, 1, 3);
  blade.translate(0, 0.5, 0);
  const position = blade.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    const y = position.getY(i);
    position.setX(i, position.getX(i) * (1 - y * 0.8) + y * y * 0.13);
  }
  const crossed = blade.clone().rotateY(Math.PI / 2);
  const geometry = mergeGeometries([blade, crossed], false);
  blade.dispose();
  crossed.dispose();
  if (!geometry) throw new Error('Unable to build grass geometry');
  const positions = geometry.getAttribute('position');
  const colors = new Float32Array(positions.count * 3);
  for (let i = 0; i < positions.count; i += 1) {
    const shade = 0.55 + Math.min(1, Math.max(0, positions.getY(i))) * 0.65;
    colors[i * 3] = shade * 0.9;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade * 0.78;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function createFernGeometry(): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 7; i += 1) {
    const frond = new THREE.PlaneGeometry(0.24, 1.25, 1, 4);
    frond.translate(0, 0.58, 0);
    const positions = frond.getAttribute('position');
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
      const y = positions.getY(vertex);
      positions.setZ(vertex, y * y * 0.55);
      positions.setX(vertex, positions.getX(vertex) * Math.sin(Math.min(1, y) * Math.PI));
    }
    frond.rotateX(-0.42 - (i % 3) * 0.13);
    frond.rotateY((i / 7) * Math.PI * 2);
    fronds.push(frond);
  }
  const geometry = mergeGeometries(fronds, false);
  fronds.forEach((frond) => frond.dispose());
  if (!geometry) throw new Error('Unable to build fern geometry');
  return geometry;
}

export class Vegetation implements WorldModule {
  private readonly grass: THREE.InstancedMesh;
  private readonly grassMaterial: THREE.MeshStandardMaterial;
  private readonly fernMaterial: THREE.MeshStandardMaterial;
  private readonly rockMaterial: THREE.MeshStandardMaterial;
  private readonly windUniform = { value: 0 };
  private readonly fullGrassCount: number;

  constructor(scene: THREE.Scene, mobile: boolean) {
    const random = seededRandom(92374);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    this.fullGrassCount = mobile ? 1500 : 2500;
    this.grassMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, side: THREE.DoubleSide, vertexColors: true });
    addWind(this.grassMaterial, this.windUniform, 'vesper-grass-wind-v1');
    this.grass = new THREE.InstancedMesh(createGrassGeometry(), this.grassMaterial, this.fullGrassCount);
    const grassPalette = ['#566443', '#6d744b', '#7d7c51', '#445b41', '#8a8055'];
    let grassIndex = 0;
    while (grassIndex < this.fullGrassCount) {
      const x = (random() - 0.5) * 78;
      const z = random() * 70 - 30;
      if (Math.abs(x - riverCenter(z)) < riverHalfWidth(z) + 0.55) continue;
      const pathX = -11 + Math.sin(z * 0.09) * 1.7;
      if (Math.abs(x - pathX) < 0.85 && random() > 0.15) continue;
      dummy.position.set(x, terrainHeight(x, z) - 0.04, z);
      dummy.rotation.set(0, random() * Math.PI, (random() - 0.5) * 0.12);
      const scale = 0.38 + random() * 1.05;
      dummy.scale.set(0.7 + random() * 0.8, scale, 0.7 + random() * 0.8);
      dummy.updateMatrix();
      this.grass.setMatrixAt(grassIndex, dummy.matrix);
      color.set(grassPalette[Math.floor(random() * grassPalette.length)]);
      this.grass.setColorAt(grassIndex, color);
      grassIndex += 1;
    }
    this.grass.instanceMatrix.needsUpdate = true;
    if (this.grass.instanceColor) this.grass.instanceColor.needsUpdate = true;
    this.grass.receiveShadow = true;
    this.grass.frustumCulled = false;
    scene.add(this.grass);

    this.fernMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.96, side: THREE.DoubleSide });
    addWind(this.fernMaterial, this.windUniform, 'vesper-fern-wind-v1');
    const ferns = new THREE.InstancedMesh(createFernGeometry(), this.fernMaterial, 170);
    for (let i = 0; i < 170; i += 1) {
      let x = (random() - 0.5) * 56;
      const z = random() * 57 - 20;
      if (Math.abs(x - riverCenter(z)) < riverHalfWidth(z) + 0.8) x -= riverHalfWidth(z) + 2;
      dummy.position.set(x, terrainHeight(x, z), z);
      dummy.rotation.set(0, random() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.45 + random() * 0.85);
      dummy.updateMatrix();
      ferns.setMatrixAt(i, dummy.matrix);
      color.set(i % 3 === 0 ? '#547054' : '#385c47');
      ferns.setColorAt(i, color);
    }
    ferns.instanceMatrix.needsUpdate = true;
    if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
    ferns.receiveShadow = true;
    scene.add(ferns);

    const rockGeometry = new THREE.IcosahedronGeometry(1, 1);
    this.rockMaterial = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.48, metalness: 0.08, flatShading: true });
    const rocks = new THREE.InstancedMesh(rockGeometry, this.rockMaterial, 38);
    const moss = new THREE.InstancedMesh(rockGeometry, new THREE.MeshStandardMaterial({ color: '#435640', roughness: 1, flatShading: true }), 38);
    const rockPositions: THREE.Vector3[] = [
      new THREE.Vector3(11, 0, 25), new THREE.Vector3(2, 0, 28), new THREE.Vector3(10, 0, 18),
      new THREE.Vector3(-1, 0, 16), new THREE.Vector3(8, 0, 8), new THREE.Vector3(-3, 0, 3),
    ];
    while (rockPositions.length < 38) {
      const z = random() * 75 - 35;
      const side = random() > 0.5 ? 1 : -1;
      const x = riverCenter(z) + side * (riverHalfWidth(z) + 0.25 + random() * 2.3);
      rockPositions.push(new THREE.Vector3(x, 0, z));
    }
    rockPositions.forEach((position, index) => {
      position.y = terrainHeight(position.x, position.z) + 0.2;
      dummy.position.copy(position);
      dummy.rotation.set(random() * 0.5, random() * Math.PI, random() * 0.4);
      const scale = index < 6 ? 0.65 + random() * 0.9 : 0.28 + random() * 0.72;
      dummy.scale.set(scale * (0.9 + random()), scale * (0.45 + random() * 0.35), scale * (0.75 + random() * 0.65));
      dummy.updateMatrix();
      rocks.setMatrixAt(index, dummy.matrix);
      color.set(index % 4 === 0 ? '#697068' : '#4d5a56');
      rocks.setColorAt(index, color);
      dummy.position.y += scale * 0.34;
      dummy.scale.multiply(new THREE.Vector3(0.84, 0.34, 0.84));
      dummy.updateMatrix();
      moss.setMatrixAt(index, dummy.matrix);
    });
    rocks.instanceMatrix.needsUpdate = true;
    moss.instanceMatrix.needsUpdate = true;
    if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
    rocks.castShadow = true;
    rocks.receiveShadow = true;
    moss.receiveShadow = true;
    scene.add(rocks, moss);

    const fallen = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.09, 0.19, 3.4, 7),
      new THREE.MeshStandardMaterial({ color: '#4c3d2e', roughness: 1 }),
      7,
    );
    for (let i = 0; i < 7; i += 1) {
      const x = -20 + random() * 18;
      const z = random() * 40 - 10;
      dummy.position.set(x, terrainHeight(x, z) + 0.16, z);
      dummy.rotation.set(Math.PI / 2 + (random() - 0.5) * 0.2, random() * Math.PI, random() * 0.3);
      dummy.scale.setScalar(0.65 + random() * 0.65);
      dummy.updateMatrix();
      fallen.setMatrixAt(i, dummy.matrix);
    }
    fallen.instanceMatrix.needsUpdate = true;
    fallen.castShadow = true;
    scene.add(fallen);

    const flowers = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(0.07, 0),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, emissive: '#8a6634', emissiveIntensity: 0.08 }),
      140,
    );
    const flowerPalette = ['#d6c78e', '#b8b9a0', '#b78363', '#d7d0b3'];
    for (let i = 0; i < 140; i += 1) {
      const x = -24 + random() * 43;
      const z = random() * 48 - 9;
      dummy.position.set(x, terrainHeight(x, z) + 0.35 + random() * 0.2, z);
      dummy.rotation.set(random(), random(), random());
      dummy.scale.setScalar(0.7 + random() * 1.2);
      dummy.updateMatrix();
      flowers.setMatrixAt(i, dummy.matrix);
      color.set(flowerPalette[Math.floor(random() * flowerPalette.length)]);
      flowers.setColorAt(i, color);
    }
    flowers.instanceMatrix.needsUpdate = true;
    if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;
    scene.add(flowers);
  }

  setQuality(quality: Quality): void {
    this.grass.count = quality === 'low' ? Math.min(1250, this.fullGrassCount) : this.fullGrassCount;
  }

  update({ elapsed, atmosphere, reducedMotion }: FrameContext): void {
    this.windUniform.value = elapsed * (reducedMotion ? 0.12 : 1);
    this.grassMaterial.color.setRGB(0.34 + atmosphere.day * 0.66, 0.42 + atmosphere.day * 0.58, 0.4 + atmosphere.day * 0.6);
    this.grassMaterial.emissive.set('#41573c').multiplyScalar(0.04 + atmosphere.day * 0.04);
    this.fernMaterial.color.copy(this.grassMaterial.color);
    this.rockMaterial.color.setRGB(0.45 + atmosphere.day * 0.55, 0.5 + atmosphere.day * 0.5, 0.56 + atmosphere.day * 0.44);
  }
}
