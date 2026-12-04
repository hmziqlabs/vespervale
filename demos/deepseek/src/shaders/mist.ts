import * as THREE from 'three';

export const mistUniforms = {
  uTime: { value: 0 },
  uColor: { value: new THREE.Color('#d9c7ac') },
  uOpacity: { value: 0.18 },
  uDrift: { value: 0.0 }
};

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uDrift;
  varying vec2 vUv;
  varying vec3 vWorld;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      sum += vnoise(p) * amp;
      p = p * 2.05 + vec2(5.1, -3.7);
      amp *= 0.5;
    }
    return sum;
  }

  void main() {
    vec2 p = vWorld.xz * 0.045 + vec2(uTime * 0.008 + uDrift, uTime * 0.003);
    float n = fbm(p + vec2(fbm(p * 2.1 + 4.0) * 0.8));
    float a = smoothstep(0.43, 0.7, n) * uOpacity;
    a *= smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    a *= smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.82, vUv.y);
    if (a < 0.002) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export function createMistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false
  });
}
