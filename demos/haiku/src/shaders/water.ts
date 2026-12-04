/** River water: layered flow normals, Fresnel sky reflection, bank foam and sun/moon glitter. */
export const WATER_VERT = /* glsl */ `
attribute float aBank;
varying vec3 vW;
varying float vBank;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vBank = aBank;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const WATER_FRAG = /* glsl */ `
precision highp float;
uniform float uTime;
uniform float uMotion;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunVis;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform float uMoonVis;
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uFoam;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
varying vec3 vW;
varying float vBank;

float h12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 flowNormal(vec2 p, float t) {
  float e = 0.06;
  vec2 a = p + vec2(t * 0.13, t * 0.07);
  vec2 b = p * 2.3 + vec2(-t * 0.19, t * 0.11);
  float h0 = vn(a) * 0.6 + vn(b) * 0.4;
  float hx = vn(a + vec2(e, 0.0)) * 0.6 + vn(b + vec2(e, 0.0)) * 0.4;
  float hz = vn(a + vec2(0.0, e)) * 0.6 + vn(b + vec2(0.0, e)) * 0.4;
  vec2 g = vec2(hx - h0, hz - h0) / e;
  return normalize(vec3(-g.x * 0.55, 1.0, -g.y * 0.55));
}

void main() {
  vec3 V = normalize(uCamPos - vW);
  vec3 n = flowNormal(vW.xz * 0.45, uTime * uMotion);
  float ndv = clamp(dot(n, V), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
  vec3 R = reflect(-V, n);
  vec3 skyRefl = mix(uHorizon, uZenith, pow(clamp(R.y, 0.0, 1.0), 0.5));
  vec3 body = mix(uDeep, uShallow, smoothstep(0.45, 1.0, vBank));
  vec3 col = mix(body, skyRefl, clamp(fres * 1.5 + 0.12, 0.0, 1.0));

  float crest = smoothstep(0.62, 0.95, vn(vW.xz * 3.1 + vec2(uTime * 0.4, -uTime * 0.3)));
  float foam = smoothstep(0.7, 1.0, vBank) * (0.35 + 0.65 * crest);
  col = mix(col, uFoam, clamp(foam, 0.0, 0.85));

  vec3 Hs = normalize(uSunDir + V);
  col += uSunCol * pow(max(dot(n, Hs), 0.0), 380.0) * uSunVis * 1.6;
  col += uSunCol * pow(max(dot(n, Hs), 0.0), 40.0) * uSunVis * 0.10;
  vec3 Hm = normalize(uMoonDir + V);
  col += uMoonCol * pow(max(dot(n, Hm), 0.0), 320.0) * uMoonVis * 0.9;

  float dist = length(uCamPos - vW);
  col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, dist));
  gl_FragColor = vec4(col, 1.0);
}`;
