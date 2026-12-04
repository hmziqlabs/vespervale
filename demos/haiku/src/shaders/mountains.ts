/** Layered ridge silhouettes. A fake ridge normal from the profile slope gives faceted light. */
export const MOUNTAIN_VERT = /* glsl */ `
attribute float aSlope;
attribute float aTop;
varying float vSlope;
varying float vTop;
varying float vY;
varying float vX;
void main() {
  vSlope = aSlope;
  vTop = aTop;
  vY = position.y;
  vX = position.x;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const MOUNTAIN_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uHaze;
uniform vec3 uKeyDir;
uniform vec3 uSnow;
uniform float uFog;
uniform float uSnowLine;
uniform float uSnowAmt;
varying float vSlope;
varying float vTop;
varying float vY;
varying float vX;

float h11(float p) { return fract(sin(p * 127.1) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float vnx(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(h11(i), h11(i + 1.0), u);
}

void main() {
  float below = max(vTop - vY, 0.0);
  float k = exp(-below * 0.06);
  vec3 n = normalize(vec3(-vSlope * 0.85 * k, 1.0, 0.55));
  float grain = vn2(vec2(vX, vY) * 0.35) * 0.6 + vn2(vec2(vX, vY) * 1.3) * 0.4;
  n = normalize(n + vec3(grain - 0.5, 0.0, grain - 0.5) * 0.22);
  float ndl = clamp(dot(n, normalize(uKeyDir)), 0.0, 1.0);
  vec3 col = mix(uShade, uLit, smoothstep(0.02, 0.6, ndl));
  float snowMask = smoothstep(uSnowLine, uSnowLine + 9.0, vY) * smoothstep(0.55, 0.9, n.y) * uSnowAmt;
  col = mix(col, uSnow * (0.5 + 0.5 * ndl), snowMask);
  col *= mix(0.7, 1.0, smoothstep(-30.0, 8.0, vY));
  gl_FragColor = vec4(mix(col, uHaze, uFog), 1.0);
}`;
