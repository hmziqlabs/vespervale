import * as THREE from 'three';
import { skyFragmentShader, skyVertexShader } from '../shaders/sky';
import type { FrameContext, WorldModule } from './types';

export class Environment implements WorldModule {
  readonly sky: THREE.Mesh;
  readonly sun: THREE.DirectionalLight;
  readonly hemisphere: THREE.HemisphereLight;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly camera: THREE.Camera;
  private readonly groundFill = new THREE.Color('#43584f');

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    this.camera = camera;
    this.skyMaterial = new THREE.ShaderMaterial({
      vertexShader: skyVertexShader,
      fragmentShader: skyFragmentShader,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uSunDirection: { value: new THREE.Vector3() },
        uMoonDirection: { value: new THREE.Vector3() },
        uLightColor: { value: new THREE.Color() },
        uTime: { value: 0 },
        uDay: { value: 1 },
        uDusk: { value: 0 },
        uNight: { value: 0 },
      },
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(270, 40, 24), this.skyMaterial);
    this.sky.renderOrder = -100;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    scene.fog = new THREE.Fog('#9da99b', 48, 166);
    this.hemisphere = new THREE.HemisphereLight('#b7c8c3', this.groundFill, 1);
    scene.add(this.hemisphere);

    this.sun = new THREE.DirectionalLight('#ffe0a1', 2);
    this.sun.position.set(25, 45, 20);
    this.sun.target.position.set(-4, 3, -9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -34;
    this.sun.shadow.camera.right = 34;
    this.sun.shadow.camera.top = 34;
    this.sun.shadow.camera.bottom = -34;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 135;
    this.sun.shadow.bias = -0.00018;
    this.sun.shadow.normalBias = 0.045;
    this.sun.shadow.radius = 2;
    scene.add(this.sun, this.sun.target);
  }

  update({ elapsed, atmosphere }: FrameContext): void {
    this.sky.position.copy(this.camera.position);
    const uniforms = this.skyMaterial.uniforms;
    uniforms.uTime.value = elapsed;
    uniforms.uZenith.value.copy(atmosphere.skyZenith);
    uniforms.uHorizon.value.copy(atmosphere.skyHorizon);
    uniforms.uSunDirection.value.copy(atmosphere.sunDirection);
    uniforms.uMoonDirection.value.copy(atmosphere.moonDirection);
    uniforms.uLightColor.value.copy(atmosphere.lightColor);
    uniforms.uDay.value = atmosphere.day;
    uniforms.uDusk.value = atmosphere.dusk;
    uniforms.uNight.value = atmosphere.night;

    if (this.sky.parent && 'fog' in this.sky.parent) {
      const fog = (this.sky.parent as THREE.Scene).fog;
      if (fog instanceof THREE.Fog) fog.color.copy(atmosphere.fogColor);
    }
    this.sun.position.copy(atmosphere.lightDirection).multiplyScalar(72).add(this.sun.target.position);
    this.sun.color.copy(atmosphere.lightColor);
    this.sun.intensity = atmosphere.keyIntensity;
    this.hemisphere.intensity = atmosphere.fillIntensity;
    this.hemisphere.color.copy(atmosphere.skyHorizon).lerp(atmosphere.skyZenith, 0.35);
    this.hemisphere.groundColor.copy(this.groundFill).multiplyScalar(0.65 + atmosphere.day * 0.35);
  }
}
