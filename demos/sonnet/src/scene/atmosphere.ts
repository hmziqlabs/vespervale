import { Color, IUniform, Material, Vector3 } from 'three';
import { EnvState } from './environment';
import { NOISE_GLSL, SKY_GLSL } from '../shaders/chunks';

type U<T> = IUniform<T>;

/** Uniform objects shared by every material (same references => one update per frame). */
export interface AtmosphereUniforms {
  uZenith: U<Color>;
  uMid: U<Color>;
  uHorizon: U<Color>;
  uSunGlow: U<Color>;
  uSunDir: U<Vector3>;
  uMoonDir: U<Vector3>;
  uGlowAmt: U<number>;
  uSunAmt: U<number>;
  uMoonAmt: U<number>;
  uNight: U<number>;
  uFogDensity: U<number>;
  uTime: U<number>;
  uWind: U<number>;
  uLeafLit: U<Color>;
  uLeafShade: U<Color>;
  uLantern: U<number>;
  uDay: U<number>;
  uLightDir: U<Vector3>;
  uLightCol: U<Color>;
  uHemiSky: U<Color>;
  uHemiGround: U<Color>;
  [key: string]: IUniform;
}

export function createAtmosphere(): AtmosphereUniforms {
  return {
    uZenith: { value: new Color() },
    uMid: { value: new Color() },
    uHorizon: { value: new Color() },
    uSunGlow: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uMoonDir: { value: new Vector3(0, 1, 0) },
    uGlowAmt: { value: 0 },
    uSunAmt: { value: 1 },
    uMoonAmt: { value: 0 },
    uNight: { value: 0 },
    uFogDensity: { value: 0.0062 },
    uTime: { value: 0 },
    uWind: { value: 1 },
    uLeafLit: { value: new Color() },
    uLeafShade: { value: new Color() },
    uLantern: { value: 0 },
    uDay: { value: 1 },
    uLightDir: { value: new Vector3(0, 1, 0) },
    uLightCol: { value: new Color() },
    uHemiSky: { value: new Color() },
    uHemiGround: { value: new Color() },
  };
}

export function syncAtmosphere(u: AtmosphereUniforms, env: EnvState, time: number): void {
  u.uZenith.value.copy(env.zenith);
  u.uMid.value.copy(env.mid);
  u.uHorizon.value.copy(env.horizon);
  u.uSunGlow.value.copy(env.sunGlow);
  u.uSunDir.value.copy(env.sunDir);
  u.uMoonDir.value.copy(env.moonDir);
  u.uGlowAmt.value = env.glowAmt;
  u.uSunAmt.value = Math.max(env.sunAmt, 0.15 * env.twilight);
  u.uMoonAmt.value = env.moonAmt;
  u.uNight.value = env.night;
  u.uTime.value = time;
  u.uLeafLit.value.copy(env.leafLit);
  u.uLeafShade.value.copy(env.leafShade);
  u.uDay.value = env.day;
  u.uLantern.value = env.lanterns;
  u.uLightDir.value.copy(env.lightDir);
  // custom shaders skip the 1/pi of three's Lambert, so fold it in here
  u.uLightCol.value.copy(env.lightColor).multiplyScalar(env.lightIntensity * 0.32);
  u.uHemiSky.value.copy(env.hemiSky).multiplyScalar(env.hemiInt * 0.9);
  u.uHemiGround.value.copy(env.hemiGround).multiplyScalar(env.hemiInt * 0.9);
}

/** GLSL header for ShaderMaterials that want the sky model + aerial perspective. */
export const SKY_HEADER = NOISE_GLSL + SKY_GLSL;
export const ATMO_HEADER = SKY_HEADER + /* glsl */ `
uniform float uFogDensity, uTime, uWind, uLantern, uDay;
uniform vec3 uLeafLit, uLeafShade, uLightDir, uLightCol, uHemiSky, uHemiGround;
vec3 atmoFogColor(vec3 viewDir){
  vec3 d = vec3(viewDir.x, max(viewDir.y, 0.0) * 0.35 + 0.015, viewDir.z);
  return skyBase(normalize(d));
}
vec3 applyAtmo(vec3 col, vec3 worldPos){
  vec3 v = worldPos - cameraPosition;
  float dist = length(v);
  float f = 1.0 - exp(-pow(dist * uFogDensity, 1.35));
  // valley mist pools low
  f = clamp(f + 0.07 * exp(-max(worldPos.y, 0.0) * 0.35) * smoothstep(20.0, 120.0, dist), 0.0, 1.0);
  return mix(col, atmoFogColor(v / dist), f);
}
`;

export interface PatchOptions {
  /** GLSL injected after begin_vertex; may use `transformed`, `wpos` (instance origin) and uTime/uWind */
  vertex?: string;
  /** GLSL injected after color_fragment; may use `diffuseColor` and `vWorld` */
  color?: string;
  /** GLSL injected after emissivemap_fragment; may modify `totalEmissiveRadiance` */
  emissive?: string;
  /** extra uniforms (also added to the shader) */
  uniforms?: Record<string, IUniform>;
  /** extra fragment header */
  fragHeader?: string;
  /** extra vertex header */
  vertHeader?: string;
  extraVarying?: string;
  /** GLSL injected after roughnessmap_fragment (MeshStandardMaterial only) */
  roughness?: string;
}

/**
 * Patch a built-in lit material so it keeps three's lights + shadow maps but uses the
 * valley's aerial perspective instead of flat fog, and optionally sways in the wind.
 */
export function patchLit(material: Material, atmo: AtmosphereUniforms, opt: PatchOptions = {}): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, atmo, opt.uniforms ?? {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform float uWind;
varying vec3 vWorld;
${opt.extraVarying ?? ''}
${opt.vertHeader ?? ''}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vec3 wpos = vec3(0.0);
#ifdef USE_INSTANCING
  wpos = instanceMatrix[3].xyz;
#endif
${opt.vertex ?? ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{
  vec4 wp4 = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp4 = instanceMatrix * wp4;
  #endif
  vWorld = (modelMatrix * wp4).xyz;
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
${ATMO_HEADER}
varying vec3 vWorld;
${opt.fragHeader ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
${opt.color ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
${opt.emissive ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
${opt.roughness ?? ''}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = applyAtmo(gl_FragColor.rgb, vWorld);');
  };
  material.customProgramCacheKey = () => (opt.vertex ?? '') + (opt.color ?? '') + (opt.emissive ?? '') + (opt.fragHeader ?? '') + (opt.roughness ?? '') + (opt.vertHeader ?? '');
}
