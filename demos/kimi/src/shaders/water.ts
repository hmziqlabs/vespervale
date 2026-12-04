export const waterVertexShader = /* glsl */ `
  attribute float aEdge;
  varying float vEdge;
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  uniform float uTime;
  void main() {
    vEdge = aEdge;
    vUv = uv;
    vec3 displaced = position;
    displaced.y += sin(position.z * 1.7 + uTime * 0.7) * 0.012;
    displaced.y += sin(position.x * 3.1 - uTime * 1.1) * 0.008;
    vec4 world = modelMatrix * vec4(displaced, 1.0);
    vWorldPosition = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const waterFragmentShader = /* glsl */ `
  precision highp float;
  varying float vEdge;
  varying vec2 vUv;
  varying vec3 vWorldPosition;
  uniform float uTime;
  uniform float uDay;
  uniform float uNight;
  uniform float uDusk;
  uniform vec3 uWaterColor;
  uniform vec3 uSkyColor;
  uniform vec3 uLightColor;
  uniform vec3 uLightDirection;
  uniform vec3 uFogColor;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }
  float noise21(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + 1.0), f.x), f.y);
  }

  void main() {
    vec2 flowUV = vWorldPosition.xz;
    float rippleA = sin(flowUV.x * 6.3 + flowUV.y * 0.55 + uTime * 1.05);
    float rippleB = sin(flowUV.x * -3.4 + flowUV.y * 3.6 - uTime * 0.72);
    float rippleC = noise21(flowUV * vec2(2.2, 0.65) + vec2(uTime * 0.15, -uTime * 0.42));
    float rippleD = noise21(flowUV * vec2(1.7, 3.8) + vec2(-uTime * 0.21, uTime * 0.34) + 17.0);
    vec3 normal = normalize(vec3((rippleC - 0.5) * 0.17 + rippleA * 0.012, 1.0, (rippleD - 0.5) * 0.14 + rippleB * 0.01));
    vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
    float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 3.2);

    float depth = 1.0 - pow(abs(vEdge), 1.6);
    vec3 shallow = mix(vec3(0.15, 0.29, 0.25), uWaterColor, 0.48);
    vec3 color = mix(shallow, uWaterColor * mix(0.5, 0.82, uDay), depth * 0.76);
    color *= 0.88 + rippleC * 0.22;
    color = mix(color, uSkyColor, (0.12 + fresnel * 0.42) * (0.65 + uDay * 0.35));

    vec3 reflectedLight = reflect(-normalize(uLightDirection), normal);
    float specular = pow(max(dot(reflectedLight, viewDirection), 0.0), 150.0);
    vec2 lightFlat = normalize(reflectedLight.xz);
    vec2 viewFlat = normalize(viewDirection.xz);
    float glitterPath = pow(max(dot(lightFlat, viewFlat), 0.0), 18.0);
    float pathMask = 1.0 - smoothstep(0.05, 0.58, abs(vEdge + 0.08));
    glitterPath *= pathMask;
    float broken = smoothstep(0.42, 0.88, noise21(flowUV * vec2(5.0, 1.4) + vec2(uTime * 0.7, -uTime * 1.4)));
    float glitter = (specular * 0.55 + glitterPath * broken * 0.22) * (0.15 + uDusk * 0.65 + uNight * 0.8) * pathMask;
    color += uLightColor * glitter;

    float bank = smoothstep(0.82, 0.985, abs(vEdge));
    float foamBreak = noise21(vec2(vUv.y * 110.0 - uTime * 0.28, vUv.x * 13.0));
    float foam = bank * smoothstep(0.44, 0.76, foamBreak + sin(vUv.y * 190.0) * 0.12);
    color = mix(color, vec3(0.63, 0.69, 0.62) * (0.35 + uDay * 0.5), foam * 0.38);

    float distanceToCamera = length(cameraPosition - vWorldPosition);
    float fog = smoothstep(55.0, 145.0, distanceToCamera);
    color = mix(color, uFogColor, fog);
    gl_FragColor = vec4(color, 1.0);
  }
`;
