import * as THREE from 'three';

export const gradeUniforms = {
  tDiffuse: { value: null as THREE.Texture | null },
  uTime: { value: 0 },
  uVignette: { value: 0.5 },
  uShadow: { value: new THREE.Color('#16313d') },
  uHighlight: { value: new THREE.Color('#e0b076') },
  uSplit: { value: 0.5 },
  uSaturation: { value: 1 },
  uContrast: { value: 1 },
  uGrain: { value: 0.014 },
  uAspect: { value: 1.6 }
};

export const GradeShader = {
  uniforms: gradeUniforms,
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform vec3 uShadow;
    uniform vec3 uHighlight;
    uniform float uSplit;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uGrain;
    uniform float uAspect;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }

    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));

      c = mix(vec3(luma), c, uSaturation);
      c = max(c, vec3(0.0));

      // gentle split-tone, weighted toward the shadows at night
      float shadowMask = 1.0 - smoothstep(0.0, 0.42, luma);
      float highMask = smoothstep(0.35, 1.15, luma);
      c += uShadow * shadowMask * uSplit * 0.055;
      c += uHighlight * highMask * uSplit * 0.05;

      // restrained contrast around a low pivot, preserving highlights for bloom
      c = (c - 0.16) * uContrast + 0.16;

      // vignette, elliptically measured
      vec2 q = vUv - 0.5;
      q.x *= uAspect;
      float vig = 1.0 - smoothstep(0.32, 0.92, length(q));
      c *= mix(1.0, vig, uVignette);

      // fine grain, refreshed at 12fps so it feels photographic rather than noisy
      float t = floor(uTime * 12.0);
      float g = hash(gl_FragCoord.xy + vec2(t * 37.0, t * 17.0)) - 0.5;
      c += g * uGrain;

      gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
    }
  `
};
