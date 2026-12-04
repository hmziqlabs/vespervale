export const gradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uNight: { value: 0 },
    uDusk: { value: 0 },
    uResolution: { value: null },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uNight;
    uniform float uDusk;
    uniform vec2 uResolution;
    varying vec2 vUv;
    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }
    void main() {
      vec3 color = texture2D(tDiffuse, vUv).rgb;
      color = (color - 0.5) * 1.055 + 0.5;
      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTone = vec3(0.018, 0.035, 0.038) * (1.0 - luminance);
      vec3 highlightTone = vec3(0.035, 0.017, -0.008) * luminance * (0.45 + uDusk * 0.55);
      color += shadowTone * (0.4 + uNight * 0.45) + highlightTone;
      vec2 centered = vUv - 0.5;
      centered.x *= uResolution.x / max(uResolution.y, 1.0);
      float vignette = smoothstep(0.86, 0.25, length(centered));
      color *= mix(0.86, 1.0, vignette);
      float grain = hash21(gl_FragCoord.xy + fract(uTime) * 173.0) - 0.5;
      color += grain * 0.016 * (0.65 + uNight * 0.35);
      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `,
};
