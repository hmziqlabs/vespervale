import * as THREE from 'three';
import type { Environment } from '../environment';

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  varying vec3 vWorld;
  uniform float uTime;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSky;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uDay;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float v = 0.0; float a = 0.5;
    for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float edge = smoothstep(0.0, 0.18, uv.x) * (1.0 - smoothstep(0.82, 1.0, uv.x));
    float flow = fbm(vec2(uv.x * 7.0, uv.y * 30.0 - uTime * 0.55));
    float ripple = fbm(vec2(uv.x * 16.0 + uTime * 0.1, uv.y * 54.0 - uTime * 1.1));
    float shimmer = smoothstep(0.55, 0.95, flow * 0.6 + ripple * 0.6);

    vec3 col = mix(uDeep, uShallow, uv.y * 0.5 + 0.3);
    col = mix(col, uSky, 0.17 + 0.12 * flow);
    col *= 0.52;
    col += uShallow * shimmer * 0.4;

    // glitter paths for sun and moon
    vec3 viewDir = normalize(cameraPosition - vWorld);
    float sd = max(dot(reflect(-uSunDir, vec3(0.0, 1.0, 0.0)), viewDir), 0.0);
    float md = max(dot(reflect(-uMoonDir, vec3(0.0, 1.0, 0.0)), viewDir), 0.0);
    float sparkle = pow(sd, 24.0) * uDay + pow(md, 30.0) * (1.0 - uDay);
    float pin = pow(shimmer, 3.0) * sparkle;
    col += uSunColor * pin * 2.6 * uDay;
    col += uMoonColor * pin * 3.4 * (1.0 - uDay);

    float alpha = (0.82 + 0.18 * shimmer) * edge;
    gl_FragColor = vec4(col, alpha);
  }
`;

export interface River {
  mesh: THREE.Mesh;
  update: (env: Environment, time: number) => void;
}

export function createRiver(): River {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-9, 0, 18),
    new THREE.Vector3(-3, 0, 2),
    new THREE.Vector3(4, 0, -16),
    new THREE.Vector3(-2, 0, -38),
    new THREE.Vector3(6, 0, -62),
    new THREE.Vector3(-4, 0, -92),
    new THREE.Vector3(2, 0, -130),
    new THREE.Vector3(-6, 0, -170),
    new THREE.Vector3(0, 0, -215),
  ]);

  const SEG = 220;
  const across = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    const p = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    const side = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
    const width = 2.2 + Math.sin(t * 9.0) * 0.7 + t * 2.4;
    for (let j = 0; j <= across; j++) {
      const u = j / across;
      const off = (u - 0.5) * width * 2;
      positions.push(p.x + side.x * off, 0.34 + Math.sin(t * 20 + u * 3) * 0.02, p.z + side.z * off);
      uvs.push(u, t);
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < across; j++) {
      const a = i * (across + 1) + j;
      const b = a + 1;
      const c = a + across + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const uniforms = {
    uTime: { value: 0 },
    uDeep: { value: new THREE.Color(0x0a1420) },
    uShallow: { value: new THREE.Color(0x2a3a4a) },
    uSky: { value: new THREE.Color(0x4a5568) },
    uSunColor: { value: new THREE.Color(0xffc890) },
    uMoonColor: { value: new THREE.Color(0xc8d8ff) },
    uSunDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
    uMoonDir: { value: new THREE.Vector3(0, 0.3, 1).normalize() },
    uDay: { value: 0 },
  };

  const mat = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;

  return {
    mesh,
    update(env: Environment, time: number) {
      uniforms.uTime.value = time;
      uniforms.uDeep.value.copy(env.colors.waterDeep);
      uniforms.uShallow.value.copy(env.colors.waterShallow);
      uniforms.uSky.value.copy(env.colors.skyHorizon).lerp(env.colors.skyTop, 0.4);
      uniforms.uSunColor.value.copy(env.colors.sun);
      uniforms.uMoonColor.value.copy(env.colors.moon);
      uniforms.uSunDir.value.copy(env.sunDir);
      uniforms.uMoonDir.value.copy(env.moonDir);
      uniforms.uDay.value = env.dayFactor;
    },
  };
}
