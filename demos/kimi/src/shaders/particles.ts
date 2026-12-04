export const fireflyVertexShader = /* glsl */ `
  attribute float aSeed;
  attribute float aSize;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBurstAge;
  uniform float uIsBurst;
  varying float vAlpha;
  void main() {
    vec3 p = position;
    float age = uBurstAge;
    if (uIsBurst > 0.5) {
      float angle = aSeed * 37.0;
      float speed = 0.7 + fract(aSeed * 17.0) * 1.5;
      p += vec3(cos(angle) * age * speed, age * (0.5 + fract(aSeed * 9.0)) - age * age * 0.055, sin(angle) * age * speed);
      vAlpha = smoothstep(0.0, 0.18, age) * (1.0 - smoothstep(2.4, 4.8, age));
    } else {
      p.x += sin(uTime * (0.22 + aSeed * 0.16) + aSeed * 31.0) * 0.8;
      p.y += sin(uTime * 0.42 + aSeed * 47.0) * 0.35;
      p.z += cos(uTime * 0.19 + aSeed * 21.0) * 0.65;
      vAlpha = 0.45 + 0.55 * sin(uTime * (0.8 + aSeed) + aSeed * 61.0) * sin(uTime * (0.8 + aSeed) + aSeed * 61.0);
    }
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(aSize * uPixelRatio * (45.0 / -mvPosition.z), 1.0, 14.0 * uPixelRatio);
  }
`;

export const fireflyFragmentShader = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying float vAlpha;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float distanceToCenter = length(p);
    float halo = smoothstep(0.5, 0.05, distanceToCenter);
    float core = smoothstep(0.15, 0.0, distanceToCenter);
    vec3 color = mix(vec3(0.72, 0.82, 0.31), vec3(1.0, 0.65, 0.19), core);
    gl_FragColor = vec4(color * (halo * 0.8 + core * 1.8), halo * vAlpha * uOpacity);
  }
`;

export const glowVertexShader = /* glsl */ `
  attribute float aSize;
  uniform float uPixelRatio;
  uniform float uTime;
  varying float vPulse;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    vPulse = 0.9 + sin(uTime * 1.3 + position.x * 2.0) * 0.1;
    gl_PointSize = clamp(aSize * uPixelRatio * (75.0 / -mvPosition.z), 2.0, 64.0 * uPixelRatio);
  }
`;

export const glowFragmentShader = /* glsl */ `
  precision highp float;
  uniform float uOpacity;
  varying float vPulse;
  void main() {
    float radius = length(gl_PointCoord - 0.5);
    float glow = pow(smoothstep(0.5, 0.0, radius), 2.4);
    gl_FragColor = vec4(vec3(1.0, 0.46, 0.12) * glow * 1.8, glow * uOpacity * vPulse);
  }
`;
