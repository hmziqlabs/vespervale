import {
  AmbientLight,
  Color,
  DirectionalLight,
  HemisphereLight,
  Object3D,
  Scene,
  Vector3
} from 'three';
import type { Palette } from '../core/palette';
import { smoothstep } from '../core/noise';

export class Lighting {
  readonly key: DirectionalLight;
  readonly fill: DirectionalLight;
  readonly hemi: HemisphereLight;
  readonly ambient: AmbientLight;
  private readonly target = new Object3D();
  private readonly tmpDir = new Vector3();
  private readonly tmpColor = new Color();

  constructor(scene: Scene) {
    this.key = new DirectionalLight('#ffe1b0', 2.4);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 230;
    this.key.shadow.camera.left = -46;
    this.key.shadow.camera.right = 46;
    this.key.shadow.camera.top = 46;
    this.key.shadow.camera.bottom = -46;
    this.key.shadow.bias = -0.00025;
    this.key.shadow.normalBias = 0.032;
    this.key.shadow.radius = 2.2;
    this.key.target = this.target;
    this.target.position.set(-4, 3, -2);
    scene.add(this.target);
    scene.add(this.key);

    this.fill = new DirectionalLight('#9fb8c4', 0.24);
    this.fill.castShadow = false;
    scene.add(this.fill);

    this.hemi = new HemisphereLight('#b7c8c9', '#2c3024', 0.75);
    scene.add(this.hemi);

    this.ambient = new AmbientLight('#b7c8c9', 0.18);
    scene.add(this.ambient);
  }

  update(palette: Palette, sunDir: Vector3, moonDir: Vector3): void {
    const sunUp = smoothstep(-0.035, 0.03, sunDir.y);
    const night = 1 - sunUp;
    this.key.color.copy(palette.moon).lerp(palette.sun, sunUp);
    this.key.intensity = palette.sunIntensity * sunUp + palette.moonIntensity * (1 - sunUp);

    const dir = sunDir.y > -0.012 ? sunDir : moonDir;
    this.tmpDir.copy(dir).multiplyScalar(95).add(this.key.target.position);
    this.key.position.copy(this.tmpDir);

    this.fill.color.copy(palette.hemiSky);
    this.fill.position.set(-dir.x * 55, 24, -dir.z * 55 + 5);
    this.fill.intensity = 0.1 + 0.3 * (1 - night);

    this.hemi.color.copy(palette.hemiSky);
    this.hemi.groundColor.copy(palette.hemiGround);
    this.hemi.intensity = palette.hemiIntensity;
    this.ambient.color.copy(palette.hemiSky);
    this.ambient.intensity = 0.07 + 0.16 * (1 - night);

    this.tmpColor.copy(palette.hemiSky).lerp(palette.moon, 0.25);
    this.fill.color.copy(this.tmpColor);
  }
}
