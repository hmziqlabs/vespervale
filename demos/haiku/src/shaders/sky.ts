/** Full-dome sky: gradient, stars, Milky Way, FBM clouds, sun and a cratered moon. */
export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // pin to the far plane
}`;

export const SKY_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uHaze;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uSunVis;
uniform vec3 uMoonDir;
uniform vec3 uMoonCol;
uniform float uMoonVis;
uniform vec3 uBandDir;
uniform float uStars;
uniform float uTime;
uniform float uCover;
uniform vec3 uCloudLit;
uniform vec3 uCloudShade;
varying vec3 vDir;

float h13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
float h12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vn2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), u.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm2(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += a * vn2(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    a *= 0.5;
  }
  return s;
}
float vn3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(h13(i), h13(i + vec3(1.0, 0.0, 0.0)), u.x), mix(h13(i + vec3(0.0, 1.0, 0.0)), h13(i + vec3(1.0, 1.0, 0.0)), u.x), u.y);
  float b = mix(mix(h13(i + vec3(0.0, 0.0, 1.0)), h13(i + vec3(1.0, 0.0, 1.0)), u.x), mix(h13(i + vec3(0.0, 1.0, 1.0)), h13(i + vec3(1.0, 1.0, 1.0)), u.x), u.y);
  return mix(a, b, u.z);
}
float fbm3(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vn3(p);
    p = p * 2.02 + vec3(3.1, 7.7, 1.3);
    a *= 0.5;
  }
  return s;
}
float starField(vec3 d, float scale, float density) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float h = h13(cell);
  if (h < density) return 0.0;
  vec3 f = fract(p) - 0.5;
  vec3 jit = (vec3(h13(cell + 3.1), h13(cell + 7.7), h13(cell + 1.9)) - 0.5) * 0.7;
  float dist = length(f - jit);
  float core = smoothstep(0.12, 0.0, dist);
  float tw = 0.8 + 0.2 * sin(uTime * (1.2 + 2.5 * h) + h * 60.0);
  return core * tw * (0.45 + 0.55 * h);
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  float up = clamp(h, 0.0, 1.0);

  vec3 col = mix(uHorizon, uZenith, pow(up, 0.45));
  col = mix(col, uHaze, pow(1.0 - up, 14.0) * 0.55);
  col = mix(col, uHorizon * 0.7, smoothstep(0.0, -0.16, h));

  // Night: a faint Milky Way wash, then stars.
  float bandD = dot(d, normalize(uBandDir));
  float band = exp(-bandD * bandD * 26.0);
  float neb = fbm3(d * 2.6 + 11.0);
  float skyMask = smoothstep(0.0, 0.3, h);
  col += vec3(0.42, 0.52, 0.7) * band * (0.15 + 0.55 * neb) * 0.3 * uStars * skyMask;
  float st = starField(d, 150.0, 0.93) + starField(d, 300.0, 0.97) * 0.8 + starField(d, 70.0, 0.985) * 0.9;
  col += vec3(0.84, 0.9, 1.0) * st * uStars * smoothstep(0.02, 0.22, h);

  // Drifting clouds that catch the dawn and dusk colour.
  float cmask = smoothstep(0.015, 0.24, h);
  vec2 cuv = d.xz / (h + 0.3) * 1.25 + vec2(uTime * 0.006, uTime * 0.0025);
  float cn = fbm2(cuv);
  float cover = smoothstep(0.62 - uCover * 0.28, 0.92, cn);
  vec3 cloudCol = mix(uCloudShade, uCloudLit, smoothstep(0.35, 0.85, cn));
  float sdot = max(dot(d, uSunDir), 0.0);
  cloudCol += uSunCol * 0.03 * pow(sdot, 5.0);
  col = mix(col, cloudCol, cover * cmask * 0.8);

  // Sun: a soft-limbed disc with a warm bloom halo.
  float sd = dot(d, uSunDir);
  float sunDisc = smoothstep(0.99906, 0.99926, sd) * uSunVis * smoothstep(-0.02, 0.02, h);
  float sunGlow = pow(max(sd, 0.0), 9.0) * 0.22 + pow(max(sd, 0.0), 60.0) * 0.12;
  col += uSunCol * (sunDisc * 2.4 + sunGlow * uSunVis * 0.6);

  // Moon: mottled maria and craters, limb darkening, cool halo.
  float md = dot(d, uMoonDir);
  float moonDisc = smoothstep(0.99935, 0.99952, md) * uMoonVis * smoothstep(-0.02, 0.02, h);
  float mot = fbm3(d * 70.0 + 5.0);
  float maria = smoothstep(0.42, 0.62, fbm3(d * 11.0 + 2.0));
  float albedo = (0.88 + 0.22 * mot) * (1.0 - 0.22 * maria);
  float limb = mix(0.78, 1.0, smoothstep(0.99935, 0.99975, md));
  col += uMoonCol * moonDisc * albedo * limb;
  col += uMoonCol * pow(max(md, 0.0), 46.0) * 0.14 * uMoonVis;

  gl_FragColor = vec4(col, 1.0);
}`;
