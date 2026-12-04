/** Shared GLSL snippets. */

export const NOISE_GLSL = /* glsl */ `
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float hash31(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash21(i), hash21(i + vec2(1, 0)), u.x), mix(hash21(i + vec2(0, 1)), hash21(i + vec2(1, 1)), u.x), u.y);
}
float vnoise3(vec3 p){
  vec3 i = floor(p), f = fract(p);
  vec3 u = f * f * (3. - 2. * f);
  float a = mix(mix(hash31(i), hash31(i + vec3(1,0,0)), u.x), mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), u.x), u.y);
  float b = mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), u.x), mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm(vec2 p){
  float s = 0., a = .5;
  for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; }
  return s;
}
float fbm3(vec2 p){
  float s = 0., a = .5;
  for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.07 + vec2(5.3, 1.7); a *= .5; }
  return s;
}
`;

/**
 * Sky colour model shared by the dome, the water reflection, the mountain haze
 * and the fog of every lit surface — so distant things dissolve into *exactly*
 * the sky colour that sits behind them, including the glow around the sun.
 */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uZenith, uMid, uHorizon, uSunGlow;
uniform vec3 uSunDir, uMoonDir;
uniform float uGlowAmt, uSunAmt, uMoonAmt, uNight;

vec3 skyBase(vec3 dir){
  float h = max(dir.y, 0.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.22, h));
  col = mix(col, uZenith, smoothstep(0.12, 0.85, h));
  float sd = max(dot(dir, uSunDir), 0.0);
  float low = 1.0 - smoothstep(0.0, 0.5, uSunDir.y);
  float horizonBand = exp(-h * 5.0);
  col += uSunGlow * uGlowAmt * (pow(sd, 3.0) * 0.28 * horizonBand * (0.4 + low) + pow(sd, 10.0) * 0.28 + pow(sd, 90.0) * 0.55) * uSunAmt;
  float md = max(dot(dir, uMoonDir), 0.0);
  col += vec3(.45, .6, .85) * (pow(md, 14.0) * 0.07 + pow(md, 120.0) * 0.28) * uMoonAmt;
  return col;
}
`;
