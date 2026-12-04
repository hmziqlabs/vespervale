/**
 * Wind is patched into stock materials with onBeforeCompile, so instancing,
 * lighting and shadows still come from three.js. One clock drives every patch.
 */
import type { IUniform } from 'three';

export const windTime: { value: number } = { value: 0 };

interface ShaderLike {
  vertexShader: string;
  uniforms: Record<string, IUniform>;
}

const DECLARE = 'uniform float uWindTime;\nuniform float uWindAmp;';

/** Grass, ferns and flowers: bend grows with height above the root (position.y in 0..1). */
export function patchBend(shader: ShaderLike, amp: number): void {
  shader.uniforms.uWindTime = windTime;
  shader.uniforms.uWindAmp = { value: amp };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + DECLARE)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 wOrg = vec3(0.0);
        #ifdef USE_INSTANCING
          wOrg = vec3(instanceMatrix[3]);
        #endif
        float wph = wOrg.x * 0.61 + wOrg.z * 0.37;
        float wb = position.y * position.y * uWindAmp;
        float gust = 0.65 + 0.35 * sin(uWindTime * 0.9 + wph * 0.5) + 0.2 * sin(uWindTime * 2.3 + wph);
        transformed.x += wb * gust;
        transformed.z += wb * 0.4 * sin(uWindTime * 1.7 + wph * 1.3);
      }`,
    );
}

/** Leaves: a light flutter around the leaf's own origin. */
export function patchFlutter(shader: ShaderLike, amp: number): void {
  shader.uniforms.uWindTime = windTime;
  shader.uniforms.uWindAmp = { value: amp };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + DECLARE)
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 wOrg = vec3(0.0);
        #ifdef USE_INSTANCING
          wOrg = vec3(instanceMatrix[3]);
        #endif
        float wph = wOrg.x * 0.9 + wOrg.y * 0.5 + wOrg.z * 0.7;
        float t = uWindTime;
        transformed += vec3(sin(t * 2.1 + wph) * 0.06, cos(t * 1.7 + wph * 1.3) * 0.05, sin(t * 1.9 + wph * 0.7) * 0.06) * uWindAmp;
      }`,
    );
}
