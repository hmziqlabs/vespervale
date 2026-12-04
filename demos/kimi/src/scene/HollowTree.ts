import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seededRandom, terrainHeight } from './math';
import { glowFragmentShader, glowVertexShader } from '../shaders/particles';
import type { FrameContext, WorldModule } from './types';

function taperedBranch(points: THREE.Vector3[], radii: number[], radialSegments: number, seed: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const random = seededRandom(seed);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const reference = new THREE.Vector3();
  for (let ring = 0; ring < points.length; ring += 1) {
    tangent.subVectors(points[Math.min(ring + 1, points.length - 1)], points[Math.max(0, ring - 1)]).normalize();
    reference.set(0, 1, 0);
    if (Math.abs(tangent.y) > 0.9) reference.set(1, 0, 0);
    normal.crossVectors(tangent, reference).normalize();
    binormal.crossVectors(tangent, normal).normalize();
    for (let side = 0; side <= radialSegments; side += 1) {
      const angle = (side / radialSegments) * Math.PI * 2;
      radial.copy(normal).multiplyScalar(Math.cos(angle)).addScaledVector(binormal, Math.sin(angle));
      const ridge = 1 + Math.sin(angle * 5 + ring * 0.7) * 0.055;
      const point = points[ring].clone().addScaledVector(radial, radii[ring] * ridge);
      positions.push(point.x, point.y, point.z);
      normals.push(radial.x, radial.y, radial.z);
      const shade = 0.74 + random() * 0.2 + Math.cos(angle * 4) * 0.035;
      colors.push(shade, shade * 0.91, shade * 0.79);
      if (ring < points.length - 1 && side < radialSegments) {
        const a = ring * (radialSegments + 1) + side;
        const b = a + radialSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}

function cylinderBetween(start: THREE.Vector3, end: THREE.Vector3, radius: number): THREE.BufferGeometry {
  const direction = new THREE.Vector3().subVectors(end, start);
  const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), 4, 1);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  geometry.applyQuaternion(quaternion);
  geometry.translate((start.x + end.x) * 0.5, (start.y + end.y) * 0.5, (start.z + end.z) * 0.5);
  return geometry;
}

const hollowVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const hollowFragment = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  uniform float uNight;
  uniform float uFlare;
  uniform float uTime;
  void main() {
    vec2 p = (vUv - 0.5) * vec2(1.0, 0.72);
    float depth = smoothstep(0.55, 0.05, length(p - vec2(0.0, -0.11)));
    float ember = (0.82 + sin(uTime * 1.7) * 0.08) * (uNight + uFlare);
    vec3 darkness = vec3(0.008, 0.012, 0.011);
    vec3 amber = vec3(0.72, 0.22, 0.035) * depth * ember;
    float inner = smoothstep(0.22, 0.0, length(p - vec2(0.05, -0.18)));
    vec3 color = darkness + amber + vec3(1.0, 0.48, 0.09) * inner * ember * 0.8;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export class HollowTree implements WorldModule {
  readonly group = new THREE.Group();
  readonly lanternPositions: THREE.Vector3[] = [];
  private readonly barkMaterial: THREE.MeshStandardMaterial;
  private readonly leafMaterial: THREE.MeshStandardMaterial;
  private readonly lanternMaterial: THREE.MeshStandardMaterial;
  private readonly hollowMaterial: THREE.ShaderMaterial;
  private readonly glowMaterial: THREE.ShaderMaterial;
  private readonly windUniform = { value: 0 };
  private readonly lanternLights: THREE.PointLight[] = [];
  private flareStarted = -100;
  private elapsed = 0;

  constructor(scene: THREE.Scene, pixelRatio: number) {
    this.group.name = 'The Hollow Tree';
    const branches: THREE.BufferGeometry[] = [];
    const leafCenters: THREE.Vector3[] = [];
    const lanternAnchors: THREE.Vector3[] = [];
    const random = seededRandom(481516);
    const baseY = terrainHeight(-9, -3) - 0.2;
    const trunkPoints = [
      [-9, 0, -3], [-9.55, 2.2, -3.05], [-8.9, 4.6, -3.35], [-9.35, 7, -3.0],
      [-8.1, 9.5, -3.4], [-8.55, 12, -3.8], [-7.15, 14.5, -4.0], [-7.75, 17, -4.25],
      [-6.55, 19.2, -4.35], [-7.0, 21.0, -4.5],
    ].map(([x, y, z]) => new THREE.Vector3(x, y + baseY, z));
    const trunkRadii = [2.65, 2.3, 1.95, 1.66, 1.4, 1.08, 0.8, 0.56, 0.32, 0.1];
    branches.push(taperedBranch(trunkPoints, trunkRadii, 14, 98));

    for (let ridge = 0; ridge < 10; ridge += 1) {
      const angle = (ridge / 10) * Math.PI * 2;
      const ridgePoints = trunkPoints.slice(0, 8).map((point, index) => {
        const radius = trunkRadii[index] * 0.99;
        return point.clone().add(new THREE.Vector3(Math.cos(angle + index * 0.12) * radius, 0, Math.sin(angle + index * 0.12) * radius));
      });
      branches.push(taperedBranch(ridgePoints, ridgePoints.map((_, index) => Math.max(0.02, 0.065 - index * 0.005)), 5, 300 + ridge));
    }

    for (let root = 0; root < 11; root += 1) {
      const angle = (root / 11) * Math.PI * 2 + random() * 0.22;
      const length = 4.5 + random() * 4.5;
      const start = new THREE.Vector3(-9 + Math.cos(angle) * 1.1, baseY + 1.35, -3 + Math.sin(angle) * 1.1);
      const middle = new THREE.Vector3(-9 + Math.cos(angle) * length * 0.55, baseY + 0.35, -3 + Math.sin(angle) * length * 0.55);
      const endX = -9 + Math.cos(angle) * length;
      const endZ = -3 + Math.sin(angle) * length;
      const end = new THREE.Vector3(endX, terrainHeight(endX, endZ) + 0.04, endZ);
      branches.push(taperedBranch([start, middle, end], [0.72, 0.42, 0.035], 8, 500 + root));
    }

    const grow = (start: THREE.Vector3, direction: THREE.Vector3, length: number, radius: number, level: number, seed: number): void => {
      const branchRandom = seededRandom(seed);
      const dir = direction.clone().normalize();
      const side = new THREE.Vector3(-dir.y, dir.x, dir.z * 0.2).normalize();
      const middleA = start.clone().addScaledVector(dir, length * 0.34).addScaledVector(side, (branchRandom() - 0.5) * length * 0.16);
      const middleB = start.clone().addScaledVector(dir, length * 0.7).addScaledVector(side, (branchRandom() - 0.5) * length * 0.22);
      const end = start.clone().addScaledVector(dir, length).add(new THREE.Vector3((branchRandom() - 0.5) * 0.65, length * 0.08, (branchRandom() - 0.5) * 0.65));
      const curve = new THREE.CatmullRomCurve3([start, middleA, middleB, end]);
      const smoothPoints = curve.getPoints(5);
      const smoothRadii = smoothPoints.map((_, index) => {
        const t = index / (smoothPoints.length - 1);
        return Math.max(0.025, radius * (0.16 + 0.84 * Math.pow(1 - t, 1.25)));
      });
      branches.push(taperedBranch(smoothPoints, smoothRadii, level > 1 ? 8 : 6, seed));
      if (level === 1) lanternAnchors.push(end.clone());
      if (level === 0) {
        const clusterCount = 5 + Math.floor(branchRandom() * 4);
        for (let i = 0; i < clusterCount; i += 1) {
          leafCenters.push(end.clone().add(new THREE.Vector3(
            (branchRandom() - 0.5) * 3.1,
            (branchRandom() - 0.35) * 2.1,
            (branchRandom() - 0.5) * 2.8,
          )));
        }
        return;
      }
      for (let child = 0; child < 2; child += 1) {
        const childDirection = dir.clone();
        childDirection.applyAxisAngle(new THREE.Vector3(0, 1, 0), (child === 0 ? -1 : 1) * (0.48 + branchRandom() * 0.55));
        childDirection.y += 0.12 + branchRandom() * 0.3;
        childDirection.x += (branchRandom() - 0.5) * 0.25;
        grow(end, childDirection, length * (0.57 + branchRandom() * 0.1), radius * 0.57, level - 1, seed * 2 + child + 17);
      }
    };

    const limbSpecs: Array<[number, THREE.Vector3, number, number]> = [
      [3, new THREE.Vector3(-0.9, 0.48, 0.15), 8.7, 0.92],
      [4, new THREE.Vector3(0.88, 0.48, 0.18), 9.2, 0.86],
      [5, new THREE.Vector3(-0.74, 0.62, -0.34), 8.1, 0.74],
      [5, new THREE.Vector3(0.48, 0.62, 0.6), 7.4, 0.68],
      [6, new THREE.Vector3(0.9, 0.4, -0.22), 7.6, 0.62],
      [6, new THREE.Vector3(-0.45, 0.74, 0.45), 6.7, 0.58],
      [7, new THREE.Vector3(0.5, 0.82, 0.08), 5.8, 0.45],
      [7, new THREE.Vector3(-0.65, 0.66, -0.35), 5.5, 0.42],
    ];
    limbSpecs.forEach(([pointIndex, direction, length, radius], index) => {
      grow(trunkPoints[pointIndex], direction, length, radius, 3, 800 + index * 113);
    });

    const merged = mergeGeometries(branches, false);
    if (!merged) throw new Error('Unable to merge Hollow Tree geometry');
    branches.forEach((geometry) => geometry.dispose());
    this.barkMaterial = new THREE.MeshStandardMaterial({
      color: '#765c42', vertexColors: true, roughness: 0.96, metalness: 0, flatShading: false,
    });
    const trunk = new THREE.Mesh(merged, this.barkMaterial);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    trunk.name = 'Ancient bark and roots';
    this.group.add(trunk);

    const leafGeometry = new THREE.IcosahedronGeometry(0.72, 1);
    this.leafMaterial = new THREE.MeshStandardMaterial({
      color: '#ffffff', roughness: 0.92, metalness: 0, flatShading: true, side: THREE.DoubleSide,
    });
    this.leafMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windUniform;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWindTime;');
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        #ifdef USE_INSTANCING
          float phase = instanceMatrix[3].x * 0.31 + instanceMatrix[3].y * 0.17 + instanceMatrix[3].z * 0.23;
          float sway = sin(uWindTime * 0.72 + phase) * 0.11 + sin(uWindTime * 1.17 + phase * 1.7) * 0.035;
          transformed.x += sway * (position.y + 0.8);
          transformed.z += sway * 0.45 * (position.y + 0.8);
        #endif
      `);
    };
    this.leafMaterial.customProgramCacheKey = () => 'vesper-leaf-wind-v1';
    const leaves = new THREE.InstancedMesh(leafGeometry, this.leafMaterial, leafCenters.length);
    const dummy = new THREE.Object3D();
    const leafColor = new THREE.Color();
    const leafPalette = ['#4c6747', '#668054', '#84915f', '#748553', '#527257'];
    leafCenters.forEach((center, index) => {
      dummy.position.copy(center);
      dummy.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
      const scale = 0.48 + random() * 0.78;
      dummy.scale.set(scale * (0.8 + random() * 0.55), scale * (0.55 + random() * 0.42), scale * (0.8 + random() * 0.5));
      dummy.updateMatrix();
      leaves.setMatrixAt(index, dummy.matrix);
      leafColor.set(leafPalette[Math.floor(random() * leafPalette.length)]);
      leaves.setColorAt(index, leafColor);
    });
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    leaves.name = 'Wind-swept crown';
    this.group.add(leaves);

    const fringeCount = leafCenters.length * 4;
    const fringe = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.24, 0.52), this.leafMaterial, fringeCount);
    let fringeIndex = 0;
    for (const center of leafCenters) {
      for (let detail = 0; detail < 4; detail += 1) {
        const angle = random() * Math.PI * 2;
        const radius = 0.55 + random() * 1.25;
        dummy.position.copy(center).add(new THREE.Vector3(Math.cos(angle) * radius, (random() - 0.5) * 1.8, Math.sin(angle) * radius));
        dummy.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
        const scale = 0.65 + random() * 0.9;
        dummy.scale.set(scale, scale * (0.8 + random() * 0.5), scale);
        dummy.updateMatrix();
        fringe.setMatrixAt(fringeIndex, dummy.matrix);
        leafColor.set(leafPalette[Math.floor(random() * leafPalette.length)]);
        fringe.setColorAt(fringeIndex, leafColor);
        fringeIndex += 1;
      }
    }
    fringe.instanceMatrix.needsUpdate = true;
    if (fringe.instanceColor) fringe.instanceColor.needsUpdate = true;
    fringe.receiveShadow = true;
    fringe.name = 'Individual leaf fringe';
    this.group.add(fringe);

    this.hollowMaterial = new THREE.ShaderMaterial({
      vertexShader: hollowVertex, fragmentShader: hollowFragment,
      uniforms: { uNight: { value: 0 }, uFlare: { value: 0 }, uTime: { value: 0 } },
      side: THREE.DoubleSide,
    });
    const hollow = new THREE.Mesh(new THREE.CircleGeometry(1, 48), this.hollowMaterial);
    hollow.position.set(-8.92, baseY + 4.15, -1.32);
    hollow.scale.set(1.02, 1.72, 1);
    hollow.rotation.z = -0.09;
    hollow.renderOrder = 3;
    hollow.name = 'Warm hollow';
    this.group.add(hollow);
    const rimMaterial = new THREE.MeshStandardMaterial({ color: '#4a382a', roughness: 1 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.18, 7, 40), rimMaterial);
    rim.position.copy(hollow.position).add(new THREE.Vector3(0, 0, -0.045));
    rim.scale.set(1.08, 1.66, 0.7);
    rim.rotation.z = -0.09;
    rim.castShadow = true;
    this.group.add(rim);

    lanternAnchors.sort((a, b) => a.x - b.x || a.y - b.y);
    for (let i = 0; i < 9; i += 1) {
      const source = lanternAnchors[Math.floor((i + 0.5) * lanternAnchors.length / 9)] ?? trunkPoints[4];
      this.lanternPositions.push(source.clone().add(new THREE.Vector3(0, -0.85 - (i % 3) * 0.22, 0.15)));
    }
    const cords: THREE.BufferGeometry[] = [];
    this.lanternPositions.forEach((position, index) => {
      cords.push(cylinderBetween(position.clone().add(new THREE.Vector3(0, 0.85 + (index % 3) * 0.22, -0.15)), position, 0.018));
    });
    const cordGeometry = mergeGeometries(cords, false);
    cords.forEach((geometry) => geometry.dispose());
    if (cordGeometry) {
      this.group.add(new THREE.Mesh(cordGeometry, new THREE.MeshStandardMaterial({ color: '#211f18', roughness: 1 })));
    }

    this.lanternMaterial = new THREE.MeshStandardMaterial({
      color: '#ffc375', emissive: '#ff7b24', emissiveIntensity: 2, roughness: 0.4,
    });
    const cores = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), this.lanternMaterial, 9);
    const cages = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.2, 0.15, 0.42, 6, 1, true),
      new THREE.MeshStandardMaterial({ color: '#38291b', roughness: 0.8, wireframe: true }),
      9,
    );
    this.lanternPositions.forEach((position, index) => {
      dummy.position.copy(position);
      dummy.rotation.set(0, index * 0.7, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      cores.setMatrixAt(index, dummy.matrix);
      cages.setMatrixAt(index, dummy.matrix);
    });
    cores.instanceMatrix.needsUpdate = true;
    cages.instanceMatrix.needsUpdate = true;
    cores.name = 'Nine waking lanterns';
    this.group.add(cores, cages);

    const glowGeometry = new THREE.BufferGeometry();
    const glowPositions = new Float32Array(this.lanternPositions.flatMap((position) => [position.x, position.y, position.z]));
    glowGeometry.setAttribute('position', new THREE.BufferAttribute(glowPositions, 3));
    glowGeometry.setAttribute('aSize', new THREE.Float32BufferAttribute(new Array(9).fill(8), 1));
    this.glowMaterial = new THREE.ShaderMaterial({
      vertexShader: glowVertexShader, fragmentShader: glowFragmentShader,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: pixelRatio }, uTime: { value: 0 }, uOpacity: { value: 0 } },
    });
    const glows = new THREE.Points(glowGeometry, this.glowMaterial);
    glows.frustumCulled = false;
    this.group.add(glows);

    [0, 4, 7].forEach((index) => {
      const light = new THREE.PointLight('#ff8a38', 0, 8, 2);
      light.position.copy(this.lanternPositions[index]);
      this.lanternLights.push(light);
      this.group.add(light);
    });
    const hollowLight = new THREE.PointLight('#ff792b', 0, 10, 2);
    hollowLight.position.copy(hollow.position).add(new THREE.Vector3(0, 0, 1));
    this.lanternLights.push(hollowLight);
    this.group.add(hollowLight);
    this.group.scale.setScalar(0.82);
    this.group.position.set(-1.62, baseY * 0.18, -0.54);
    scene.add(this.group);
  }

  trigger(): void {
    this.flareStarted = this.elapsed;
  }

  update(context: FrameContext): void {
    const { elapsed, atmosphere, pixelRatio, reducedMotion } = context;
    this.elapsed = elapsed;
    const flare = Math.max(0, 1 - (elapsed - this.flareStarted) / 2.4);
    this.windUniform.value = elapsed * (reducedMotion ? 0.15 : 1);
    this.barkMaterial.color.set('#765c42').multiplyScalar(0.62 + atmosphere.day * 0.3);
    this.barkMaterial.emissive.set('#61503c').multiplyScalar(0.055 + atmosphere.night * 0.02 + flare * 0.035);
    this.leafMaterial.color.setRGB(
      0.36 + atmosphere.day * 0.64 + atmosphere.dusk * 0.12,
      0.52 + atmosphere.day * 0.48 - atmosphere.dusk * 0.1,
      0.5 + atmosphere.day * 0.5 - atmosphere.dusk * 0.18,
    );
    this.leafMaterial.emissive.set('#58765b').multiplyScalar(0.08 + atmosphere.day * 0.12 + atmosphere.dusk * 0.05 + flare * 0.04);
    const awake = Math.max(0, atmosphere.night * 0.95 + atmosphere.dusk * 0.18 + flare * 0.8);
    const pulse = 0.92 + Math.sin(elapsed * 1.3) * 0.08;
    this.lanternMaterial.emissiveIntensity = (0.15 + awake * 5.2) * pulse;
    this.lanternMaterial.color.set('#ffc375').multiplyScalar(0.4 + awake * 0.6);
    this.hollowMaterial.uniforms.uNight.value = atmosphere.night;
    this.hollowMaterial.uniforms.uFlare.value = flare;
    this.hollowMaterial.uniforms.uTime.value = elapsed;
    this.glowMaterial.uniforms.uTime.value = elapsed;
    this.glowMaterial.uniforms.uOpacity.value = Math.min(1, awake * 0.72);
    this.glowMaterial.uniforms.uPixelRatio.value = pixelRatio;
    this.lanternLights.forEach((light, index) => {
      light.intensity = awake * (index === this.lanternLights.length - 1 ? 23 : 12) * pulse;
    });
  }
}
