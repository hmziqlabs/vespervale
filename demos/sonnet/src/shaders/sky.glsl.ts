import { SKY_HEADER } from '../scene/atmosphere';

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main(){
  vDir = position;
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // pin to the far plane
}
`;

export const skyFragment = /* glsl */ `
varying vec3 vDir;
uniform float uTime;
uniform float uStarAmt;
uniform vec3 uCloudLit, uCloudShade;
${SKY_HEADER}

// crater field: dark pits with a bright rim, two scales
float craters(vec2 p){
  float v = 0.0;
  for (int s = 0; s < 2; s++){
    float sc = s == 0 ? 5.0 : 11.0;
    vec2 q = p * sc + float(s) * 7.3;
    vec2 g = floor(q), f = fract(q);
    float best = 1.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
      vec2 o = vec2(float(i), float(j));
      vec2 h = hash22(g + o);
      float r = 0.18 + 0.22 * h.x;
      float d = length(o + h - f) / r;
      best = min(best, d);
    }
    v += (smoothstep(1.0, 0.55, best) * 0.6 - smoothstep(1.25, 0.95, best) * smoothstep(0.85, 1.0, best) * -0.5) * (s == 0 ? 1.0 : 0.6);
  }
  return v;
}

vec3 moonDisc(vec3 dir, out float alpha){
  alpha = 0.0;
  float ang = dot(dir, uMoonDir);
  if (ang < 0.99) return vec3(0.0);
  vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir));
  vec3 B = cross(uMoonDir, T);
  const float R = 0.036;
  vec2 uv = vec2(dot(dir, T), dot(dir, B)) / R;
  float r = length(uv);
  alpha = 1.0 - smoothstep(0.955, 1.0, r);
  if (alpha <= 0.0) return vec3(0.0);
  float z = sqrt(max(1.0 - r * r, 0.0));
  vec3 n = vec3(uv, z);
  vec3 L = normalize(vec3(-0.62, 0.3, 0.72));
  float lit = smoothstep(-0.12, 0.42, dot(n, L));
  float maria = smoothstep(0.42, 0.62, fbm3(uv * 1.7 + 3.0) + 0.25 * vnoise(uv * 4.0));
  float cr = craters(uv);
  vec3 albedo = mix(vec3(0.80, 0.82, 0.86), vec3(0.40, 0.45, 0.54), maria);
  albedo *= 1.0 + cr * 0.22;
  albedo *= 0.8 + 0.2 * z;
  vec3 col = albedo * (lit * 1.7 + 0.05);
  col += vec3(0.45, 0.62, 1.0) * pow(1.0 - z, 3.0) * 0.35 * lit; // cool rim
  return col;
}

void main(){
  vec3 dir = normalize(vDir);
  vec3 col = skyBase(dir);
  float h = dir.y;

  // ---- sun disc with soft limb
  float sd = dot(dir, uSunDir);
  float sAng = acos(clamp(sd, -1.0, 1.0));
  float lowSun = 1.0 - smoothstep(0.0, 0.45, uSunDir.y);
  vec3 sunCol = mix(vec3(1.0, 0.96, 0.84), vec3(1.0, 0.62, 0.30), lowSun);
  float disc = 1.0 - smoothstep(0.020, 0.031, sAng);
  col += sunCol * disc * 5.5 * smoothstep(-0.1, 0.05, uSunDir.y);

  // ---- milky way
  if (uStarAmt > 0.01 && h > 0.0){
    vec3 n = normalize(vec3(0.42, 0.52, -0.74));
    float bd = dot(dir, n);
    float band = exp(-bd * bd / 0.018);
    float lanes = 0.55 + 0.45 * vnoise3(dir * 12.0);
    float clouds = vnoise3(dir * 5.0 + 3.0);
    float mw = band * lanes * (0.35 + 0.65 * clouds);
    float core = exp(-pow(dot(dir, normalize(vec3(-0.3, 0.45, -0.6))) - 1.0, 2.0) / 0.01);
    col += (vec3(0.42, 0.52, 0.80) * mw * 0.11 + vec3(0.75, 0.6, 0.5) * mw * core * 0.06) * uStarAmt * smoothstep(0.0, 0.2, h);
  }

  // ---- clouds (fbm on a plane projected onto the dome)
  if (h > 0.0){
    vec2 p = dir.xz / (h + 0.16) * 0.9;
    p += vec2(uTime * 0.006, uTime * 0.0025);
    float d0 = fbm(p * 1.1);
    float cover = smoothstep(0.48, 0.74, d0 + 0.2 * (1.0 - uNight * 0.7) - 0.1);
    float d1 = fbm((p + uSunDir.xz * 0.06) * 1.1);
    float shade = clamp(0.55 + (d0 - d1) * 5.0, 0.0, 1.0);
    vec3 cc = mix(uCloudShade, uCloudLit, shade);
    float rim = pow(max(sd, 0.0), 6.0);
    cc += uSunGlow * uGlowAmt * rim * (1.0 - cover * 0.5) * 0.35 * uSunAmt;
    float mdp = max(dot(dir, uMoonDir), 0.0);
    cc += vec3(0.5, 0.65, 0.95) * pow(mdp, 12.0) * 0.35 * uMoonAmt;
    // far clouds melt into the horizon haze
    float fade = smoothstep(0.0, 0.3, h);
    cc = mix(skyBase(normalize(vec3(dir.x, 0.0, dir.z))), cc, fade);
    float alpha = cover * fade * 0.92;
    col = mix(col, cc, alpha);
  }

  // ---- moon over the clouds' glow but under their body
  float ma;
  vec3 mc = moonDisc(dir, ma);
  col = mix(col, mc, ma * (0.15 + 0.85 * smoothstep(-0.05, 0.05, uMoonDir.y)));

  gl_FragColor = vec4(max(col, 0.0), 1.0);
}
`;
