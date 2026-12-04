export const skyVertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const skyFragmentShader = /* glsl */ `
  precision highp float;
  varying vec3 vDirection;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uSunDirection;
  uniform vec3 uMoonDirection;
  uniform vec3 uLightColor;
  uniform float uTime;
  uniform float uDay;
  uniform float uDusk;
  uniform float uNight;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise21(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
               mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), f.x), f.y);
  }
  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    mat2 rotation = mat2(0.8, -0.6, 0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      value += noise21(p) * amplitude;
      p = rotation * p * 2.03 + 7.1;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float altitude = max(dir.y, 0.0);
    float gradient = pow(clamp(altitude * 1.45, 0.0, 1.0), 0.58);
    vec3 color = mix(uHorizon, uZenith, gradient);
    color *= mix(0.68, 1.0, smoothstep(-0.18, 0.04, dir.y));

    vec2 skyUV = vec2(atan(dir.z, dir.x) / 6.2831853 + 0.5, asin(dir.y) / 3.1415926 + 0.5);
    float cloudNoise = fbm(vec2(skyUV.x * 6.0 + uTime * 0.0022, skyUV.y * 9.0 - uTime * 0.0007));
    float cloudDetail = fbm(vec2(skyUV.x * 15.0 - uTime * 0.003, skyUV.y * 18.0));
    float clouds = smoothstep(0.4, 0.64, cloudNoise * 0.78 + cloudDetail * 0.32);
    clouds *= smoothstep(-0.025, 0.14, dir.y) * (1.0 - smoothstep(0.7, 0.96, dir.y));
    vec3 cloudDay = vec3(0.88, 0.85, 0.74);
    vec3 cloudDusk = vec3(0.88, 0.47, 0.32);
    vec3 cloudNight = vec3(0.075, 0.12, 0.17);
    vec3 cloudColor = mix(cloudNight, cloudDay, uDay);
    cloudColor = mix(cloudColor, cloudDusk, uDusk * 0.72);
    float litEdge = smoothstep(0.45, 0.8, cloudDetail) * (0.25 + uDusk * 0.55);
    cloudColor += uLightColor * litEdge * 0.18;
    color = mix(color, cloudColor, clouds * mix(0.42, 0.7, uDay));

    float milkyBand = exp(-pow(abs(dot(dir, normalize(vec3(-0.48, 0.58, 0.66)))) * 7.0, 1.6));
    float milkyTexture = fbm(skyUV * vec2(14.0, 8.0) + 19.0);
    color += vec3(0.12, 0.16, 0.21) * milkyBand * milkyTexture * uNight * smoothstep(0.05, 0.35, dir.y) * 0.34;

    vec2 starGrid = skyUV * vec2(390.0, 195.0);
    vec2 starCell = floor(starGrid);
    vec2 starLocal = fract(starGrid) - 0.5;
    float starSeed = hash21(starCell);
    vec2 starOffset = vec2(hash21(starCell + 3.7), hash21(starCell + 9.2)) - 0.5;
    float starDistance = length(starLocal - starOffset * 0.72);
    float star = smoothstep(0.065, 0.008, starDistance) * step(0.982, starSeed);
    float twinkle = 0.68 + 0.32 * sin(uTime * (0.7 + starSeed * 1.7) + starSeed * 80.0);
    float starVisibility = uNight * smoothstep(0.0, 0.2, dir.y) * (1.0 - clouds * 0.85);
    color += vec3(0.78, 0.87, 1.0) * star * twinkle * starVisibility * (0.65 + starSeed * 1.6);

    float sunDot = dot(dir, normalize(uSunDirection));
    float sunDisc = smoothstep(0.99976, 0.99988, sunDot);
    float sunGlow = pow(max(sunDot, 0.0), 420.0);
    vec3 sunColor = mix(vec3(1.0, 0.52, 0.24), vec3(1.0, 0.91, 0.66), uDay);
    color += sunColor * sunGlow * (0.045 + uDusk * 0.065) * (1.0 - clouds * 0.65);
    color = mix(color, sunColor * 1.5, sunDisc * (1.0 - clouds * 0.7) * smoothstep(-0.04, 0.03, uSunDirection.y));

    float moonDot = dot(dir, normalize(uMoonDirection));
    float moonDisc = smoothstep(0.99952, 0.99974, moonDot);
    float moonHalo = pow(max(moonDot, 0.0), 220.0);
    vec2 moonUV = vec2(atan(dir.z, dir.x), asin(dir.y)) * 185.0;
    float mottling = fbm(moonUV + 31.0);
    float crater = smoothstep(0.34, 0.74, mottling);
    vec3 moonColor = mix(vec3(0.55, 0.67, 0.73), vec3(0.91, 0.94, 0.88), crater);
    float moonVisibility = smoothstep(-0.035, 0.045, uMoonDirection.y) * (0.28 + uNight * 0.72);
    color += vec3(0.32, 0.48, 0.64) * moonHalo * moonVisibility * 0.18;
    color = mix(color, moonColor * (0.8 + uNight * 0.65), moonDisc * moonVisibility * (1.0 - clouds * 0.75));

    gl_FragColor = vec4(color, 1.0);
  }
`;
