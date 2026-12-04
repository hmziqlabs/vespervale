import { Mesh, SphereGeometry } from 'three';
import { createSkyMaterial, skyUniforms } from '../shaders/sky';
import type { Palette } from '../core/palette';
import type { Vector3 } from 'three';

export interface SkyBuild {
  mesh: Mesh;
  material: ReturnType<typeof createSkyMaterial>;
}

export function buildSky(): SkyBuild {
  const material = createSkyMaterial();
  const mesh = new Mesh(new SphereGeometry(720, 48, 28), material);
  mesh.name = 'sky-dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -20;
  return { mesh, material };
}

export function paintSky(
  sky: SkyBuild,
  palette: Palette,
  sunDir: Vector3,
  moonDir: Vector3,
  sunVisible: number,
  moonVisible: number,
  stars: number,
  elapsed: number
): void {
  const u = skyUniforms;
  u.uZenith.value.copy(palette.zenith);
  u.uMid.value.copy(palette.mid);
  u.uHorizon.value.copy(palette.horizon);
  u.uBelow.value.copy(palette.below);
  u.uHaze.value.copy(palette.haze);
  u.uSunColor.value.copy(palette.sun);
  u.uMoonColor.value.copy(palette.moon);
  u.uCloudLit.value.copy(palette.cloudLit);
  u.uCloudShade.value.copy(palette.cloudShade);
  u.uSunDir.value.copy(sunDir);
  u.uMoonDir.value.copy(moonDir);
  u.uSunVis.value = sunVisible;
  u.uMoonVis.value = moonVisible;
  u.uStars.value = stars;
  u.uCloudAmount.value = palette.cloudAmount;
  u.uTime.value = elapsed;
}
