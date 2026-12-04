import * as THREE from 'three';

export function createOpeningMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uGlow: { value: 0 },
      uColor: { value: new THREE.Color('#ff8f3d') }
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uGlow;
      uniform vec3 uColor;
      varying vec2 vUv;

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
        for (int i = 0; i < 3; i++) {
          sum += vnoise(p) * amp;
          p = p * 2.1 + 3.3;
          amp *= 0.5;
        }
        return sum;
      }

      void main() {
        vec2 p = (vUv - 0.5) * vec2(1.0, 1.32);
        float edgeNoise = (fbm(vUv * 6.0 + 4.0) - 0.5) * 0.09;
        float d = length(p) + edgeNoise;
        float mask = 1.0 - smoothstep(0.36, 0.44, d);
        if (mask < 0.01) discard;

        vec3 soot = vec3(0.006, 0.005, 0.004);
        vec3 inner = vec3(0.055, 0.028, 0.014);
        vec3 color = mix(inner, soot, smoothstep(0.1, 0.4, d));
        color = mix(color, soot * 0.6, smoothstep(0.3, 0.44, d));

        // embers keep to the lower throat, not the whole mouth
        float ember = smoothstep(0.24, 0.0, length((p - vec2(0.0, -0.08)) * vec2(1.0, 1.25)));
        float flicker = 0.82 + 0.13 * sin(uTime * 2.1) + 0.05 * sin(uTime * 5.3 + 1.7);
        color += uColor * uGlow * ember * flicker * 0.72;
        color += uColor * uGlow * 0.045;
        gl_FragColor = vec4(color, mask);
      }
    `,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  });
}
