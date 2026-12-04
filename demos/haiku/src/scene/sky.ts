import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { SKY_FRAG, SKY_VERT } from '../shaders/sky';
import type { Atmosphere } from '../core/palette';
import type { Solar } from '../core/solar';

export interface Sky {
  readonly mesh: Mesh;
  update(atmo: Atmosphere, solar: Solar, elapsed: number, center: Vector3): void;
}

/** A dome that follows the camera. It is drawn first and never writes depth. */
export function createSky(): Sky {
  const uniforms = {
    uZenith: { value: new Color() },
    uHorizon: { value: new Color() },
    uHaze: { value: new Color() },
    uSunDir: { value: new Vector3(0, 1, 0) },
    uSunCol: { value: new Color() },
    uSunVis: { value: 0 },
    uMoonDir: { value: new Vector3(0, 1, 0) },
    uMoonCol: { value: new Color() },
    uMoonVis: { value: 0 },
    uBandDir: { value: new Vector3(0.55, 0.3, -0.78).normalize() },
    uStars: { value: 0 },
    uTime: { value: 0 },
    uCover: { value: 0.5 },
    uCloudLit: { value: new Color() },
    uCloudShade: { value: new Color() },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: BackSide,
    depthWrite: false,
    depthTest: false,
  });
  const mesh = new Mesh(new SphereGeometry(900, 48, 28), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;

  return {
    mesh,
    update(atmo, solar, elapsed, center) {
      mesh.position.copy(center);
      uniforms.uZenith.value.copy(atmo.c.zenith);
      uniforms.uHorizon.value.copy(atmo.c.horizon);
      uniforms.uHaze.value.copy(atmo.c.haze);
      uniforms.uSunDir.value.copy(solar.sunDir);
      uniforms.uSunCol.value.copy(atmo.sunHDR);
      uniforms.uSunVis.value = solar.sunVis;
      uniforms.uMoonDir.value.copy(solar.moonDir);
      uniforms.uMoonCol.value.copy(atmo.moonHDR);
      uniforms.uMoonVis.value = solar.moonVis;
      uniforms.uStars.value = atmo.starAmount;
      uniforms.uTime.value = elapsed;
      uniforms.uCover.value = atmo.cloudCover;
      uniforms.uCloudLit.value.copy(atmo.c.cloudLit);
      uniforms.uCloudShade.value.copy(atmo.c.cloudShade);
    },
  };
}
