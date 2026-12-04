/** Fireflies, lantern glow, birds and ground mist. All additive or simple, all one draw call each. */
export const FIREFLY_VERT = /* glsl */ `
attribute vec4 aData; // x: seed, y: size, z: unused, w: speed
uniform float uTime;
uniform float uAmt;
uniform float uPixel;
uniform float uBurst;
uniform vec3 uOrigin;
varying float vAlpha;
varying float vHue;
void main() {
  float s = aData.x;
  float sp = aData.w;
  vec3 p = position;
  p.x += sin(uTime * 0.21 * sp + s * 6.28) * 1.7 + sin(uTime * 0.57 * sp + s * 12.0) * 0.45;
  p.y += sin(uTime * 0.29 * sp + s * 9.0) * 0.6;
  p.z += cos(uTime * 0.18 * sp + s * 5.1) * 1.7;
  vec3 away = p - uOrigin;
  p += (away / (length(away) + 0.001)) * uBurst * (3.0 + 7.0 * fract(s * 13.7));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float blink = 0.5 + 0.5 * sin(uTime * (0.9 + 1.6 * fract(s * 7.3)) + s * 31.0);
  blink = blink * blink * blink;
  vAlpha = uAmt * (0.25 + 0.75 * blink);
  vHue = fract(s * 3.7);
  gl_PointSize = aData.y * uPixel * (30.0 / max(-mv.z, 0.1));
}`;

export const FIREFLY_FRAG = /* glsl */ `
varying float vAlpha;
varying float vHue;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float core = smoothstep(0.5, 0.0, d);
  float a = core * core * vAlpha;
  vec3 warm = vec3(1.0, 0.66, 0.26);
  vec3 green = vec3(0.7, 1.0, 0.42);
  vec3 col = mix(warm, green, smoothstep(0.35, 0.8, vHue));
  gl_FragColor = vec4(col * a * 2.6, a);
}`;

export const GLOW_VERT = /* glsl */ `
attribute float aSize;
uniform float uPixel;
uniform float uGlow;
varying float vG;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uPixel * (34.0 / max(-mv.z, 0.1));
  vG = uGlow;
}`;

export const GLOW_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vG;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = pow(smoothstep(0.5, 0.0, d), 2.2) * vG;
  gl_FragColor = vec4(uColor * a * 3.0, a);
}`;

export const BIRD_VERT = /* glsl */ `
attribute float aTip;
attribute float aSide;
uniform float uTime;
uniform float uFlapRate;
varying float vFog;
void main() {
  vec3 p = position;
  float ph = float(gl_InstanceID) * 2.399963;
  float flap = sin(uTime * uFlapRate + ph);
  p.y += aTip * flap * 0.38 * abs(aSide);
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vFog = clamp((-mv.z - 120.0) / 380.0, 0.0, 1.0);
}`;

export const BIRD_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uFogColor;
varying float vFog;
void main() {
  gl_FragColor = vec4(mix(uColor, uFogColor, vFog * 0.75), 1.0);
}`;

export const MIST_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const MIST_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec3 uColor;
uniform float uAmt;
uniform float uSeed;
varying vec2 vUv;
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vn(p);
    p = p * 2.1 + vec2(4.3, 1.7);
    a *= 0.5;
  }
  return s;
}
void main() {
  vec2 p = vec2(vUv.x * 12.0 + uSeed + uTime * 0.035, vUv.y * 2.2 - uTime * 0.012);
  float n = fbm(p);
  float bottom = smoothstep(0.0, 0.35, vUv.y);
  float top = 1.0 - smoothstep(0.5, 1.0, vUv.y);
  float edge = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
  float a = smoothstep(0.38, 0.82, n) * bottom * top * edge * uAmt;
  gl_FragColor = vec4(uColor, a);
}`;
