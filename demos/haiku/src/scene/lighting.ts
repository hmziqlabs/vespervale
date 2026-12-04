import { DirectionalLight, HemisphereLight, PointLight, Scene, Vector3 } from 'three';
import type { Atmosphere } from '../core/palette';
import type { Solar } from '../core/solar';

export interface Lighting {
  readonly key: DirectionalLight;
  readonly hemi: HemisphereLight;
  update(solar: Solar, atmo: Atmosphere, focus: Vector3, lanternAmount: number): void;
  setShadowSize(size: number): void;
}

/** The key light is the sun by day and the moon by night. Its shadow frustum hugs the focus point. */
export function createLighting(scene: Scene, shadowSize: number, lanternPositions: Vector3[]): Lighting {
  const key = new DirectionalLight(0xffffff, 2);
  key.castShadow = true;
  key.shadow.bias = -0.00045;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 2.5;
  const cam = key.shadow.camera;
  cam.left = -62;
  cam.right = 62;
  cam.top = 62;
  cam.bottom = -62;
  cam.near = 1;
  cam.far = 340;
  cam.updateProjectionMatrix();
  key.shadow.mapSize.set(shadowSize, shadowSize);
  scene.add(key, key.target);

  const hemi = new HemisphereLight(0xffffff, 0x333333, 1);
  scene.add(hemi);

  const lanterns = lanternPositions.map((p) => {
    const light = new PointLight(0xffaa55, 0, 24, 1.8);
    light.position.copy(p);
    scene.add(light);
    return light;
  });

  return {
    key,
    hemi,
    update(solar, atmo, focus, lanternAmount) {
      key.target.position.copy(focus);
      key.position.copy(focus).addScaledVector(solar.keyDir, 150);
      key.color.copy(atmo.c.key);
      key.intensity = atmo.keyIntensity;
      hemi.color.copy(atmo.c.hemiSky);
      hemi.groundColor.copy(atmo.c.hemiGround);
      hemi.intensity = atmo.hemiIntensity;
      for (const l of lanterns) {
        l.color.copy(atmo.c.lantern);
        l.intensity = lanternAmount * 6.5;
      }
    },
    setShadowSize(size: number) {
      key.shadow.map?.dispose();
      key.shadow.map = null;
      key.shadow.mapSize.set(size, size);
    },
  };
}
