import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './math';
import type { Atmosphere } from './types';

const PALETTE = {
  dayHorizon: new THREE.Color('#d9d3b7'),
  duskHorizon: new THREE.Color('#ef9a6c'),
  nightHorizon: new THREE.Color('#183345'),
  dayZenith: new THREE.Color('#789aa6'),
  duskZenith: new THREE.Color('#555672'),
  nightZenith: new THREE.Color('#050f1d'),
  dayFog: new THREE.Color('#aeb5a3'),
  duskFog: new THREE.Color('#95786f'),
  nightFog: new THREE.Color('#102832'),
  dayLight: new THREE.Color('#fff0c5'),
  duskLight: new THREE.Color('#ffab68'),
  nightLight: new THREE.Color('#93b9d6'),
  dayWater: new THREE.Color('#446e6c'),
  duskWater: new THREE.Color('#5d6265'),
  nightWater: new THREE.Color('#102d3b'),
};

export function createAtmosphere(): Atmosphere {
  return {
    time: 17.6667,
    day: 1,
    dusk: 0,
    night: 0,
    sunHeight: 0,
    sunDirection: new THREE.Vector3(),
    moonDirection: new THREE.Vector3(),
    lightDirection: new THREE.Vector3(),
    skyHorizon: new THREE.Color(),
    skyZenith: new THREE.Color(),
    fogColor: new THREE.Color(),
    lightColor: new THREE.Color(),
    waterColor: new THREE.Color(),
    keyIntensity: 1,
    fillIntensity: 1,
  };
}

function twilightBlend(target: THREE.Color, day: THREE.Color, dusk: THREE.Color, night: THREE.Color, dayAmount: number, duskAmount: number, nightAmount: number): void {
  target.copy(night).multiplyScalar(nightAmount);
  target.r += day.r * dayAmount + dusk.r * duskAmount * 0.72;
  target.g += day.g * dayAmount + dusk.g * duskAmount * 0.72;
  target.b += day.b * dayAmount + dusk.b * duskAmount * 0.72;
  const total = nightAmount + dayAmount + duskAmount * 0.72;
  target.multiplyScalar(1 / Math.max(total, 0.001));
}

export function updateAtmosphere(atmosphere: Atmosphere, time: number): void {
  const phase = ((time - 6) / 12) * Math.PI;
  const sunHeight = Math.sin(phase);
  const day = smoothstep(-0.16, 0.19, sunHeight);
  const night = 1 - day;
  const dusk = 1 - smoothstep(0.07, 0.58, Math.abs(sunHeight));
  const lateral = -0.15 + Math.cos(phase) * 0.05;

  atmosphere.time = time;
  atmosphere.day = day;
  atmosphere.night = night;
  atmosphere.dusk = dusk;
  atmosphere.sunHeight = sunHeight;
  atmosphere.sunDirection.set(lateral, sunHeight * 0.23 + 0.16, -0.85).normalize();
  atmosphere.moonDirection.set(lateral, -sunHeight * 0.1 + 0.11, -0.85).normalize();
  atmosphere.lightDirection.copy(atmosphere.sunDirection).multiplyScalar(day);
  atmosphere.lightDirection.addScaledVector(atmosphere.moonDirection, night).normalize();
  if (atmosphere.lightDirection.lengthSq() < 0.01) atmosphere.lightDirection.copy(atmosphere.moonDirection);

  twilightBlend(atmosphere.skyHorizon, PALETTE.dayHorizon, PALETTE.duskHorizon, PALETTE.nightHorizon, day, dusk, night);
  twilightBlend(atmosphere.skyZenith, PALETTE.dayZenith, PALETTE.duskZenith, PALETTE.nightZenith, day, dusk, night);
  twilightBlend(atmosphere.fogColor, PALETTE.dayFog, PALETTE.duskFog, PALETTE.nightFog, day, dusk, night);
  twilightBlend(atmosphere.lightColor, PALETTE.dayLight, PALETTE.duskLight, PALETTE.nightLight, day, dusk, night);
  twilightBlend(atmosphere.waterColor, PALETTE.dayWater, PALETTE.duskWater, PALETTE.nightWater, day, dusk, night);
  atmosphere.keyIntensity = lerp(0.48, 2.5, day) + dusk * 0.18;
  atmosphere.fillIntensity = lerp(0.58, 1.32, day) + dusk * 0.12;
}

export function daylightAt(time: number): number {
  const height = Math.sin(((time - 6) / 12) * Math.PI);
  return clamp(smoothstep(-0.16, 0.19, height));
}
