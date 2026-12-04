import * as THREE from 'three';

export const skyUniforms = {
  uZenith: { value: new THREE.Color('#617986') },
  uMid: { value: new THREE.Color('#929795') },
  uHorizon: { value: new THREE.Color('#e9b98f') },
  uBelow: { value: new THREE.Color('#5c4c3a') },
  uHaze: { value: new THREE.Color('#d9ad86') },
  uSunColor: { value: new THREE.Color('#ffbe7e') },
  uMoonColor: { value: new THREE.Color('#dfe8ef') },
  uCloudLit: { value: new THREE.Color('#efc5a6') },
  uCloudShade: { value: new THREE.Color('#86878a') },
  uSunDir: { value: new THREE.Vector3(-0.4, 0.2, -0.9).normalize() },
  uMoonDir: { value: new THREE.Vector3(0.1, 0.5, -0.85).normalize() },
  uTime: { value: 0 },
  uStars: { value: 0 },
  uSunVis: { value: 1 },
  uMoonVis: { value: 0 },
  uCloudAmount: { value: 0.6 }
};

const vertex = /* glsl */ `
  varying vec3 vDir;

  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uBelow;
  uniform vec3 uHaze;
  uniform vec3 uSunColor;
  uniform vec3 uMoonColor;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShade;
  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform float uTime;
  uniform float uStars;
  uniform float uSunVis;
  uniform float uMoonVis;
  uniform float uCloudAmount;
  varying vec3 vDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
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
      p = p * 2.03 + vec2(17.31, -9.77);
      amp *= 0.5;
    }
    return sum;
  }

  float starLayer(vec3 dir, float scale, float threshold, float seed) {
    vec3 p = dir * scale;
    vec3 id = floor(p);
    vec3 f = fract(p) - 0.5;
    float r = hash31(id + seed);
    vec3 off = vec3(hash31(id + 1.7), hash31(id + 4.3), hash31(id + 9.1)) - 0.5;
    float d = length(f - off * 0.62);
    float core = 1.0 - smoothstep(0.0, 0.16, d);
    core += (1.0 - smoothstep(0.0, 0.34, d)) * 0.22;
    float twinkle = 0.62 + 0.38 * sin(uTime * (0.5 + r * 2.2) + r * 61.0);
    return core * twinkle * smoothstep(threshold, 1.0, r) * (0.3 + 0.7 * r);
  }

  void main() {
    vec3 dir = normalize(vDir);
    float h = clamp(dir.y, -0.22, 1.0);

    vec3 sky = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
    sky = mix(sky, uZenith, smoothstep(0.16, 0.82, h));
    sky = mix(uBelow, sky, smoothstep(-0.14, 0.0, h));

    // Warm atmospheric haze gathered over the horizon.
    float hazeBand = exp(-max(dir.y, 0.0) * 8.5) * smoothstep(-0.02, 0.04, dir.y);
    sky = mix(sky, uHaze, hazeBand * 0.42);

    // Stars, split across three scales. Cheap enough for a full-screen dome.
    float stars = 0.0;
    if (dir.y > 0.02) {
      stars += starLayer(dir, 150.0, 0.968, 1.0);
      stars += starLayer(dir, 290.0, 0.978, 7.0) * 0.82;
      stars += starLayer(dir, 510.0, 0.987, 13.0) * 0.55;
      stars *= smoothstep(0.02, 0.22, dir.y) * uStars;
    }

    // The galaxy is a soft, tilted band — a stain of light, not confetti.
    vec3 bandNormal = normalize(vec3(0.52, 0.16, 0.84));
    float band = exp(-pow(dot(dir, bandNormal) / 0.19, 2.0));
    vec2 mwUv = vec2(atan(dir.z, dir.x) * 2.1, dir.y * 5.6);
    float mw = fbm(mwUv * 1.35 + vec2(3.1, 1.7));
    mw = smoothstep(0.38, 0.82, mw) * band;
    vec3 starColor = mix(vec3(0.62, 0.74, 0.94), vec3(1.0, 0.86, 0.66), hash31(floor(dir * 120.0)));
    sky += starColor * stars * 1.35;
    sky += vec3(0.36, 0.45, 0.6) * mw * uStars * 0.2;

    // Clouds: slow domain-warped fbm, tinted by the hour.
    float cloudAlpha = 0.0;
    if (dir.y > 0.015) {
      vec2 cuv = dir.xz / (dir.y + 0.13);
      cuv = cuv * 0.44 + vec2(uTime * 0.0032, uTime * 0.0014);
      vec2 warp = vec2(fbm(cuv * 1.7 + 4.3), fbm(cuv * 1.7 - 2.1));
      float n = fbm(cuv * 2.1 + warp * 0.55 + 9.0);
      float shape = smoothstep(0.5, 0.72, n);
      float fade = smoothstep(0.02, 0.16, dir.y) * (1.0 - smoothstep(0.5, 0.98, dir.y));
      cloudAlpha = shape * fade * uCloudAmount;
      vec3 cloudCol = mix(uCloudShade, uCloudLit, smoothstep(0.48, 0.82, n));
      float sunNear = pow(max(dot(dir, uSunDir), 0.0), 4.0);
      float moonNear = pow(max(dot(dir, uMoonDir), 0.0), 22.0);
      cloudCol += uSunColor * sunNear * 0.23 * uSunVis;
      cloudCol += uMoonColor * moonNear * 0.035 * uMoonVis;
      cloudCol += uSunColor * pow(max(dot(dir, uSunDir), 0.0), 60.0) * 0.4 * uSunVis;
      sky = mix(sky, cloudCol, cloudAlpha * 0.9);
      stars *= 1.0 - cloudAlpha * 0.85;
    }

    // Sun: disc, limb, corona.
    float sunAngle = acos(clamp(dot(dir, uSunDir), -1.0, 1.0));
    float sunR = sunAngle / 0.013;
    float sunDisc = 1.0 - smoothstep(0.86, 1.02, sunR);
    vec3 sunCore = mix(uSunColor * 1.7, uSunColor * 4.6, 1.0 - smoothstep(0.15, 0.9, sunR));
    sky = mix(sky, sunCore, sunDisc * uSunVis);
    float sunGlow = pow(max(dot(dir, uSunDir), 0.0), 620.0) * 0.85
                  + pow(max(dot(dir, uSunDir), 0.0), 70.0) * 0.36
                  + pow(max(dot(dir, uSunDir), 0.0), 9.0) * 0.10;
    sky += uSunColor * sunGlow * (0.4 + 0.6 * uSunVis);

    // Moon: cool disc with crater mottling and a fine halo.
    float moonAngle = acos(clamp(dot(dir, uMoonDir), -1.0, 1.0));
    float moonR = moonAngle / 0.019;
    float moonDisc = 1.0 - smoothstep(0.84, 1.0, moonR);
    float mot = fbm(vec2(dot(dir, vec3(1.0, 0.2, 0.4)), dot(dir, vec3(-0.3, 0.9, 0.1))) * 19.0 + 8.0);
    float mot2 = fbm(vec2(dot(dir, vec3(0.2, 0.4, 1.0)), dot(dir, vec3(0.8, -0.2, 0.5))) * 37.0 + 2.0);
    vec3 moonCol = mix(uMoonColor * 0.56, uMoonColor * 1.12, smoothstep(0.3, 0.75, mot));
    moonCol *= 0.86 + 0.22 * smoothstep(0.55, 0.85, mot2);
    moonCol += uMoonColor * 0.32 * smoothstep(0.86, 0.99, moonR);
    sky = mix(sky, moonCol * 1.9, moonDisc * uMoonVis);
    float moonHalo = pow(max(dot(dir, uMoonDir), 0.0), 1100.0) * 0.42
                   + pow(max(dot(dir, uMoonDir), 0.0), 110.0) * 0.11
                   + pow(max(dot(dir, uMoonDir), 0.0), 18.0) * 0.018;
    sky += uMoonColor * moonHalo * uMoonVis;

    // Fine dithering stops the gradient from banding on 8-bit displays.
    float dither = (hash21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0;
    gl_FragColor = vec4(max(sky + dither, vec3(0.0)), 1.0);
  }
`;

export function createSkyMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false
  });
}
