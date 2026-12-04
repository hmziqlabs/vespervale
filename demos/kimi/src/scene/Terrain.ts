import * as THREE from 'three';
import { fbm2, riverCenter, riverHalfWidth, smoothstep, terrainHeight } from './math';
import type { FrameContext, WorldModule } from './types';

const mistVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const mistFragment = /* glsl */ `
  precision mediump float;
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
  }
  void main() {
    vec2 p = vWorld.xz * 0.055 + vec2(uTime * 0.008, uTime * -0.004);
    float n = noise(p) * 0.65 + noise(p * 2.07 + 8.0) * 0.35;
    float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(0.0, 0.2, 1.0 - vUv.x);
    edge *= smoothstep(0.0, 0.15, vUv.y) * smoothstep(0.0, 0.15, 1.0 - vUv.y);
    float alpha = smoothstep(0.36, 0.76, n) * edge * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

export class Terrain implements WorldModule {
  private readonly material: THREE.MeshStandardMaterial;
  private readonly mistMaterials: THREE.ShaderMaterial[] = [];

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.PlaneGeometry(155, 172, 112, 124);
    geometry.rotateX(-Math.PI / 2);
    const position = geometry.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    const moss = new THREE.Color('#4b5a45');
    const sage = new THREE.Color('#73765a');
    const earth = new THREE.Color('#80745c');
    const path = new THREE.Color('#9a8b6c');
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const z = position.getZ(i) - 22;
      const y = terrainHeight(x, z);
      position.setY(i, y);
      const variation = fbm2(x * 0.12 + 4, z * 0.12, 3) * 0.5 + 0.5;
      color.copy(moss).lerp(sage, variation);
      color.lerp(earth, smoothstep(1.4, 5.5, y) * 0.45);
      const pathX = -11 + Math.sin(z * 0.09) * 1.7;
      const pathAmount = (1 - smoothstep(0.65, 1.65, Math.abs(x - pathX))) * smoothstep(-8, 12, z);
      color.lerp(path, pathAmount * 0.58);
      const bankDistance = Math.abs(x - riverCenter(z)) - riverHalfWidth(z);
      color.multiplyScalar(0.82 + smoothstep(-0.2, 2.2, bankDistance) * 0.18);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    this.material = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.98, metalness: 0 });
    const ground = new THREE.Mesh(geometry, this.material);
    ground.position.z = -22;
    ground.receiveShadow = true;
    scene.add(ground);

    for (let i = 0; i < 3; i += 1) {
      const material = new THREE.ShaderMaterial({
        vertexShader: mistVertex,
        fragmentShader: mistFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0.08 },
          uColor: { value: new THREE.Color('#bac2b1') },
        },
      });
      const mist = new THREE.Mesh(new THREE.PlaneGeometry(105 - i * 9, 126 - i * 12), material);
      mist.rotation.x = -Math.PI / 2;
      mist.position.set((i - 1) * 7, 0.55 + i * 0.42, -24 - i * 8);
      mist.renderOrder = 4 + i;
      scene.add(mist);
      this.mistMaterials.push(material);
    }
  }

  update({ elapsed, atmosphere }: FrameContext): void {
    this.material.emissive.copy(atmosphere.fogColor).multiplyScalar(0.025 + atmosphere.night * 0.02);
    this.material.color.setRGB(
      0.4 + atmosphere.day * 0.6 + atmosphere.dusk * 0.06,
      0.45 + atmosphere.day * 0.55,
      0.5 + atmosphere.day * 0.5,
    );
    this.mistMaterials.forEach((material, index) => {
      material.uniforms.uTime.value = elapsed + index * 18;
      material.uniforms.uOpacity.value = 0.035 + atmosphere.night * 0.055 + atmosphere.dusk * 0.025;
      material.uniforms.uColor.value.copy(atmosphere.fogColor).lerp(atmosphere.lightColor, atmosphere.dusk * 0.18);
    });
  }
}
