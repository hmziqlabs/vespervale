/** Final display-space grade: filmic S-curve, teal/amber split tone, vignette and fine grain. */
export const GRADE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const GRADE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uTime;
uniform vec2 uRes;
uniform float uNight;
varying vec2 vUv;
float rnd(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  vec3 col = clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0);
  vec3 s = col * col * (3.0 - 2.0 * col);
  col = mix(col, s, 0.22);
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  vec3 shadowTint = mix(vec3(0.9, 1.0, 1.03), vec3(0.86, 0.95, 1.06), uNight);
  vec3 highTint = vec3(1.05, 1.0, 0.92);
  col *= mix(shadowTint, highTint, smoothstep(0.25, 0.9, l));
  col = clamp((col - 0.5) * 1.06 + 0.5, 0.0, 1.0);
  vec2 q = (vUv - 0.5) * vec2(1.1, 1.25);
  col *= clamp(1.0 - dot(q, q) * 1.05, 0.0, 1.0);
  float g = rnd(vUv * uRes + fract(uTime * 7.13) * 91.7) - 0.5;
  col += g * 0.035 * (1.0 - l * 0.5);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
