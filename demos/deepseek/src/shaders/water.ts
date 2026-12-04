import * as THREE from 'three';

export const waterUniforms = {
  uTime: { value: 0 },
  uShallow: { value: new THREE.Color('#5f7467') },
  uDeep: { value: new THREE.Color('#1b3135') },
  uHorizon: { value: new THREE.Color('#e9b98f') },
  uZenith: { value: new THREE.Color('#617986') },
  uSunColor: { value: new THREE.Color('#ffbe7e') },
  uMoonColor: { value: new THREE.Color('#dfe8ef') },
  uSunDir: { value: new THREE.Vector3(-0.4, 0.2, -0.9).normalize() },
  uMoonDir: { value: new THREE.Vector3(0.1, 0.5, -0.85).normalize() },
  uSunPower: { value: 2.4 },
  uMoonPower: { value: 0 },
  uLantern: { value: 0 },
  uFogColor: { value: new THREE.Color('#c3b6a1') },
  uFogDensity: { value: 0.0042 },
  uNight: { value: 0 }
};

const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vDepth;

  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vec4 mv = viewMatrix * world;
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uShallow;
  uniform vec3 uDeep;
  uniform vec3 uHorizon;
  uniform vec3 uZenith;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uSunPower;
  uniform float uMoonPower;
  uniform float uLantern;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  uniform float uNight;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying float vDepth;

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
      p = p * 2.03 + vec2(7.3, -4.1);
      amp *= 0.5;
    }
    return sum;
  }

  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 0.54 + p.y * 1.17 + t * 0.62) * 0.52;
    h += sin(p.x * -1.13 + p.y * 0.66 + t * 0.87 + 2.1) * 0.27;
    h += sin((p.x * 0.73 + p.y * 1.85) + t * 1.32 + 0.7) * 0.11;
    h += sin(p.x * 2.35 - p.y * 1.42 + t * 1.85) * 0.035;
    return h;
  }

  void main() {
    vec3 V = normalize(cameraPosition - vWorld);
    vec2 p = vWorld.xz;
    vec2 q = p + vec2(0.12, 0.85) * uTime * 0.12;

    // Gradients stay gentle: broad swells first, glints second.
    float e = 0.32;
    float h0 = waveHeight(q, uTime);
    float hx = waveHeight(q + vec2(e, 0.0), uTime);
    float hz = waveHeight(q + vec2(0.0, e), uTime);
    vec3 N = normalize(vec3((h0 - hx) * 0.085, 1.0, (h0 - hz) * 0.07));

    // one broader swell, computed analytically (cheap enough for full-screen water)
    float a1 = p.x * 0.31 + p.y * 0.47 + uTime * 0.11;
    float a2 = p.x * 0.18 - p.y * 0.26 + uTime * 0.07;
    float gx = cos(a1) * 0.31 * 0.5 + cos(a2) * 0.18 * 0.32;
    float gz = cos(a1) * 0.47 * 0.5 - cos(a2) * 0.26 * 0.32;
    N = normalize(N + vec3(gx * 0.045, 0.0, gz * 0.045));

    float edge = abs(vUv.x * 2.0 - 1.0);
    float depthMix = smoothstep(0.12, 0.94, edge);
    vec3 water = mix(uDeep, uShallow, depthMix * 0.62);
    float streak = fbm(vec2(p.x * 0.55, p.y * 1.7 - uTime * 0.06));
    water *= 0.9 + 0.14 * streak;
    water *= 0.94 + 0.06 * smoothstep(0.0, 0.45, vUv.x) * smoothstep(1.0, 0.55, vUv.x);

    vec3 R = reflect(-V, N);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.4);
    vec3 reflected = mix(uHorizon, uZenith, smoothstep(0.0, 0.5, max(R.y, 0.0)));
    reflected *= 0.5;
    water = mix(water, reflected, clamp(fres * 0.16 + 0.012, 0.0, 0.2));

    // Sun and moon glitter, broken by a slow mask so it reads as water surface.
    vec3 sunHalf = normalize(uSunDir + V);
    vec3 moonHalf = normalize(uMoonDir + V);
    float broken = smoothstep(0.3, 0.72, fbm(p * 0.9 + vec2(uTime * 0.07, -uTime * 0.04)));
    float sunSpec = pow(max(dot(N, sunHalf), 0.0), 460.0) * 3.1 + pow(max(dot(N, sunHalf), 0.0), 56.0) * 0.22;
    float moonSpec = pow(max(dot(N, moonHalf), 0.0), 620.0) * 4.2 + pow(max(dot(N, moonHalf), 0.0), 70.0) * 0.26;
    water += uSunColor * sunSpec * uSunPower * (0.35 + 0.65 * broken) * 0.11;
    water += uMoonColor * moonSpec * uMoonPower * (0.35 + 0.65 * broken) * 0.42;

    // Long glitter path toward whichever body is above the ridge.
    float sunPath = pow(max(dot(R, uSunDir), 0.0), 34.0) * 0.12 + pow(max(dot(R, uSunDir), 0.0), 260.0) * 0.55;
    float moonPath = pow(max(dot(R, uMoonDir), 0.0), 48.0) * 0.12 + pow(max(dot(R, uMoonDir), 0.0), 330.0) * 0.8;
    water += uSunColor * sunPath * uSunPower * 0.06 * (0.55 + 0.45 * broken);
    water += uMoonColor * moonPath * uMoonPower * 0.55 * (0.55 + 0.45 * broken);
    water += uMoonColor * uMoonPower * pow(max(dot(R, uMoonDir), 0.0), 16.0) * 0.04;
    water += uSunColor * uSunPower * pow(max(dot(R, uSunDir), 0.0), 16.0) * 0.015;

    // Wet edge, thin foam, a little moss-dark seam.
    float bank = smoothstep(0.8, 0.99, edge);
    float foamNoise = fbm(vec2(vUv.y * 24.0 + uTime * 0.05, vUv.x * 3.2));
    float foam = bank * smoothstep(0.52, 0.72, foamNoise) * 0.28;
    foam += smoothstep(0.955, 0.998, edge) * 0.12;
    water += mix(uMoonColor, uHorizon, 0.35) * foam * (0.08 + uSunPower * 0.028 + uMoonPower * 0.05);
    water *= mix(1.0, 0.78, smoothstep(0.94, 1.0, edge));

    // Lantern warmth pools along the left bank after dark.
    float lampPool = exp(-abs(vWorld.x + 4.2) * 0.23) * exp(-abs(vWorld.z - 2.0) * 0.06) * uLantern;
    water += vec3(1.0, 0.47, 0.16) * lampPool * 0.03 * (0.65 + 0.35 * sin(uTime * 1.1 + vWorld.z * 0.4));

    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vDepth * vDepth);
    water = mix(water, uFogColor, fogFactor);

    gl_FragColor = vec4(max(water, vec3(0.0)), 1.0);
  }
`;

export function createWaterMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.DoubleSide,
    toneMapped: false
  });
}
