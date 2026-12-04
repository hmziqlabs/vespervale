import * as THREE from 'three';

export type Quality = 'auto' | 'high' | 'low';
export type DayMode = 'day' | 'night' | 'auto';

export interface Atmosphere {
  time: number;
  day: number;
  dusk: number;
  night: number;
  sunHeight: number;
  sunDirection: THREE.Vector3;
  moonDirection: THREE.Vector3;
  lightDirection: THREE.Vector3;
  skyHorizon: THREE.Color;
  skyZenith: THREE.Color;
  fogColor: THREE.Color;
  lightColor: THREE.Color;
  waterColor: THREE.Color;
  keyIntensity: number;
  fillIntensity: number;
}

export interface FrameContext {
  elapsed: number;
  delta: number;
  atmosphere: Atmosphere;
  pixelRatio: number;
  reducedMotion: boolean;
}

export interface WorldModule {
  update(context: FrameContext): void;
  setQuality?(quality: Quality): void;
}
