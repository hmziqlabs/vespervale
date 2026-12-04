import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshDepthMaterial,
  MeshStandardMaterial, PlaneGeometry, RGBADepthPacking, Scene, ShaderMaterial, Sphere, Vector3,
} from 'three';
import { TREE_SCALE, TREE_X, TREE_Z, sampleGround } from './geography';
import { buildTree } from './tree-builder';
import { patchFlutter } from '../shaders/wind';
import type { Atmosphere } from '../core/palette';

const HOLLOW_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const HOLLOW_FRAG = /* glsl */ `
uniform float uGlow;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  vec2 q = (vUv - 0.5) * vec2(1.0, 0.7);
  float r = length(q) * 2.0;
  float core = smoothstep(0.98, 0.0, r);
  vec3 deep = vec3(0.012, 0.01, 0.008);
  vec3 glow = uColor * (0.3 + 1.6 * uGlow) * (0.4 + 0.6 * core);
  vec3 col = mix(deep, glow, core * core * (0.2 + uGlow));
  col = mix(col, vec3(0.02, 0.015, 0.012), smoothstep(0.7, 1.0, r) * 0.6);
  gl_FragColor = vec4(col, 1.0);
}`;

export interface Tree {
  readonly group: Group;
  readonly anchor: Vector3;
  readonly hitSphere: Sphere;
  readonly lanterns: Vector3[];
  readonly hollow: Vector3;
  update(atmo: Atmosphere, elapsed: number, flare: number): void;
}

/** Places the Hollow Tree on the left bank and wires its materials into the day/night palette. */
export function createTree(scene: Scene, seed = 4217): Tree {
  const bp = buildTree(seed);
  const groundY = sampleGround(TREE_X, TREE_Z).h;
  const group = new Group();
  group.position.set(TREE_X, groundY, TREE_Z);
  group.scale.setScalar(TREE_SCALE);
  group.rotation.y = 0.35;
  scene.add(group);

  const barkMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: DoubleSide });
  const bark = new Mesh(bp.bark, barkMat);
  bark.castShadow = true;
  bark.receiveShadow = true;
  group.add(bark);

  const logMesh = new Mesh(bp.log, barkMat);
  logMesh.castShadow = true;
  logMesh.receiveShadow = true;
  group.add(logMesh);

  const leafGeo = new BufferGeometry();
  const lp = new Float32Array([0, 0.55, 0, 0.22, 0.05, 0, 0, -0.5, 0, -0.22, 0.05, 0]);
  leafGeo.setAttribute('position', new BufferAttribute(lp, 3));
  leafGeo.setIndex([0, 1, 2, 0, 2, 3]);
  leafGeo.computeVertexNormals();
  const leafMat = new MeshStandardMaterial({ roughness: 0.7, side: DoubleSide, emissive: new Color('#ffb866'), emissiveIntensity: 0 });
  leafMat.onBeforeCompile = (shader) => patchFlutter(shader, 1.0);
  leafMat.customProgramCacheKey = () => 'leaf-flutter';
  const leafDepth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide });
  leafDepth.onBeforeCompile = (shader) => patchFlutter(shader, 1.0);
  leafDepth.customProgramCacheKey = () => 'leaf-flutter-depth';
  const leaves = new InstancedMesh(leafGeo, leafMat, bp.leafMatrices.length);
  leaves.castShadow = true;
  leaves.receiveShadow = true;
  leaves.customDepthMaterial = leafDepth;
  const tint = new Color();
  bp.leafMatrices.forEach((m, i) => {
    leaves.setMatrixAt(i, m);
    const v = 0.78 + 0.3 * ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) / 2;
    tint.setRGB(v * 0.98, v, v * 0.9);
    leaves.setColorAt(i, tint);
  });
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  group.add(leaves);

  const hollowMat = new ShaderMaterial({
    uniforms: { uGlow: { value: 0 }, uColor: { value: new Color('#ffb25a') } },
    vertexShader: HOLLOW_VERT,
    fragmentShader: HOLLOW_FRAG,
  });
  const hollow = new Mesh(new PlaneGeometry(bp.hollowSize.w, bp.hollowSize.h), hollowMat);
  hollow.position.copy(bp.hollow);
  group.add(hollow);

  const lanternMat = new MeshStandardMaterial({ color: '#3a2a20', roughness: 0.5, emissive: new Color('#ffb866'), emissiveIntensity: 0 });
  const lanternMesh = new InstancedMesh(new IcosahedronGeometry(0.2, 1), lanternMat, bp.lanterns.length);
  const lm = new Matrix4();
  bp.lanterns.forEach((p, i) => {
    lm.makeTranslation(p.x, p.y, p.z);
    lanternMesh.setMatrixAt(i, lm);
  });
  lanternMesh.instanceMatrix.needsUpdate = true;
  group.add(lanternMesh);

  group.updateMatrixWorld(true);
  const toWorld = (p: Vector3): Vector3 => p.clone().applyMatrix4(group.matrixWorld);
  const crown = bp.crown;
  const hitSphere = new Sphere(toWorld(new Vector3(crown.x, crown.y, crown.z)), crown.r * 0.9 * TREE_SCALE);

  return {
    group,
    anchor: toWorld(new Vector3(crown.x + 7, crown.y + 2, crown.z)),
    hitSphere,
    lanterns: bp.lanterns.map(toWorld),
    hollow: toWorld(bp.hollow),
    update(atmo, elapsed, flare) {
      const lant = atmo.lanternAmount;
      leafMat.color.copy(atmo.c.leaf);
      leafMat.emissive.copy(atmo.c.lantern);
      leafMat.emissiveIntensity = 0.06 * lant + 0.12 * flare;
      hollowMat.uniforms.uGlow.value = Math.min(1, 0.9 * lant + 0.8 * flare);
      lanternMat.emissiveIntensity = (0.25 + 2.6 * lant) * (0.9 + 0.1 * Math.sin(elapsed * 1.3));
      barkMat.color.setScalar(1 - 0.3 * atmo.nightAmount);
    },
  };
}
