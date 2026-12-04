import * as THREE from 'three';

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  precision highp float;
  varying vec3 vDir;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGlow;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform float uStar;
  uniform float uTime;
  uniform float uDay;

  float hash21(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.02 + 13.1;
      a *= 0.5;
    }
    return v;
  }

  vec2 sphereUV(vec3 d) {
    return vec2(atan(d.z, d.x) / 6.2831853 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.1415926 + 0.5);
  }

  float starLayer(vec3 d, float scale, float density, float radius, float twinkle) {
    vec2 sp = sphereUV(d) * scale;
    vec2 id = floor(sp);
    vec2 f = fract(sp) - 0.5;
    float h = hash21(id);
    float sel = step(1.0 - density, h);
    vec2 off = (vec2(hash21(id + 3.7), hash21(id + 9.1)) - 0.5) * 0.7;
    float dist = length(f - off);
    float core = pow(max(1.0 - dist / radius, 0.0), 6.0);
    float tw = 0.75 + 0.25 * sin(uTime * (1.2 + h * 2.6) + h * 40.0);
    return sel * core * (0.35 + 0.65 * hash21(id + 1.7)) * tw * twinkle;
  }

  float stars(vec3 d, float twinkle) {
    return starLayer(d, 240.0, 0.16, 0.5, twinkle) * 1.0
         + starLayer(d, 610.0, 0.1, 0.42, twinkle) * 0.55;
  }

  float milkyWay(vec3 d) {
    vec3 n = normalize(vec3(0.42, 0.5, -0.76));
    float band = exp(-pow(dot(d, n) / 0.26, 2.0));
    float mott = fbm(sphereUV(d) * vec2(9.0, 5.0) + 4.0);
    float dust = smoothstep(0.35, 0.8, fbm(sphereUV(d) * vec2(20.0, 11.0) + 2.0));
    return band * (0.35 + 0.65 * mott) * (1.0 - 0.35 * dust);
  }

  void main() {
    vec3 d = normalize(vDir);
    float up = clamp(d.y, -1.0, 1.0);
    float h = pow(1.0 - max(up, 0.0), 3.0);
    vec3 col = mix(uTop, uHorizon, h);
    col = mix(col, uGlow, smoothstep(0.0, 0.35, h) * 0.55);

    // below horizon: settle into a deep haze
    col = mix(col, uHorizon * 0.42, 1.0 - smoothstep(-0.35, 0.0, up));

    float sunDot = dot(d, uSunDir);
    float moonDot = dot(d, uMoonDir);

    // sun disc + bloom
    float sunDisc = smoothstep(0.99915, 0.99962, sunDot);
    float sunHalo = pow(max(sunDot, 0.0), 90.0) * 0.55 + pow(max(sunDot, 0.0), 14.0) * 0.18;
    col += uSunColor * (sunDisc * 2.2 + sunHalo);

    // moon disc with soft maria and limb
    float moonDisc = smoothstep(0.99918, 0.9996, moonDot);
    float moonHalo = pow(max(moonDot, 0.0), 120.0) * 0.35 + pow(max(moonDot, 0.0), 18.0) * 0.08;
    float maria = 0.82 + 0.18 * fbm(sphereUV(d) * 30.0);
    float limb = smoothstep(0.99968, 0.99995, moonDot);
    col += uMoonColor * (moonDisc * (1.1 + 0.6 * maria) * (0.6 + 0.4 * limb) + moonHalo * 1.6);

    // horizon azimuth glow toward sun/moon
    vec2 dh = normalize(d.xz + 1e-5);
    vec2 sh = normalize(uSunDir.xz + 1e-5);
    vec2 mh = normalize(uMoonDir.xz + 1e-5);
    float azSun = pow(max(dot(dh, sh), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.55, abs(up)));
    float azMoon = pow(max(dot(dh, mh), 0.0), 8.0) * (1.0 - smoothstep(0.0, 0.5, abs(up)));
    col += uSunColor * azSun * 0.22 * uDay;
    col += uMoonColor * azMoon * 0.1 * (1.0 - uDay);

    // stars + milky way
    float night = 1.0 - uDay;
    col += vec3(0.82, 0.86, 1.0) * stars(d, night) * uStar * night * night * 1.1;
    float mw = milkyWay(d);
    col += mix(vec3(0.34, 0.36, 0.52), vec3(0.62, 0.58, 0.7), mw) * mw * 0.5 * night;

    // drifting clouds
    float horizonMask = smoothstep(-0.02, 0.22, up) * (1.0 - smoothstep(0.15, 0.85, up));
    vec2 cuv = d.xz / max(up + 0.18, 0.06) * 0.55;
    float cl = fbm(cuv * 0.9 + vec2(uTime * 0.006, uTime * 0.002));
    cl = smoothstep(0.52, 0.86, cl) * horizonMask;
    vec3 cloudLit = mix(uHorizon * 1.15, uGlow * 1.3, 0.5) + uSunColor * 0.12;
    col = mix(col, cloudLit, cl * 0.55);

    // subtle dither to avoid banding
    col += (hash21(gl_FragCoord.xy) - 0.5) * 0.006;

    gl_FragColor = vec4(col, 1.0);
  }
`;

export interface SkyUniforms {
  [key: string]: THREE.IUniform;
  uSunDir: THREE.IUniform<THREE.Vector3>;
  uMoonDir: THREE.IUniform<THREE.Vector3>;
  uTop: THREE.IUniform<THREE.Color>;
  uHorizon: THREE.IUniform<THREE.Color>;
  uGlow: THREE.IUniform<THREE.Color>;
  uSunColor: THREE.IUniform<THREE.Color>;
  uMoonColor: THREE.IUniform<THREE.Color>;
  uStar: THREE.IUniform<number>;
  uTime: THREE.IUniform<number>;
  uDay: THREE.IUniform<number>;
}

export function createSky(): { mesh: THREE.Mesh; uniforms: SkyUniforms } {
  const uniforms: SkyUniforms = {
    uSunDir: { value: new THREE.Vector3(0, 0.4, -1).normalize() },
    uMoonDir: { value: new THREE.Vector3(0, 0.3, 1).normalize() },
    uTop: { value: new THREE.Color(0x0b1020) },
    uHorizon: { value: new THREE.Color(0x2a2030) },
    uGlow: { value: new THREE.Color(0x6a4a4a) },
    uSunColor: { value: new THREE.Color(0xffc890) },
    uMoonColor: { value: new THREE.Color(0xd8e2ff) },
    uStar: { value: 1 },
    uTime: { value: 0 },
    uDay: { value: 0 },
  };

  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(800, 48, 32),
    new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms };
}
