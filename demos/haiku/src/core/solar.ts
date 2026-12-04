import { Vector3 } from 'three';
import { DEG, TAU, smoothstep, wrapHours } from './math';

/** Highest the sun or moon climbs (radians). Kept low so both stay inside the frame. */
export const MAX_ELEV = 18 * DEG;
const AZ_BIAS = -10 * DEG; // noon sits a little left of centre
const AZ_EAST = 35 * DEG;  // the dawn arc sweeps wide to the right
const AZ_WEST = 10 * DEG;  // the dusk arc settles just left of centre

export interface Solar {
  readonly sunDir: Vector3;
  readonly moonDir: Vector3;
  /** Sine of the solar angle: positive by day, negative by night. */
  sinSun: number;
  sunVis: number;
  moonVis: number;
  /** Palette blend weights. They always sum to 1. */
  dayW: number;
  duskW: number;
  nightW: number;
  /** Direction of the main light: the sun by day, the moon by night, blended at the horizon. */
  readonly keyDir: Vector3;
}

export function createSolar(): Solar {
  return {
    sunDir: new Vector3(0, 1, 0),
    moonDir: new Vector3(0, 1, 0),
    sinSun: 0,
    sunVis: 0,
    moonVis: 0,
    dayW: 0,
    duskW: 0,
    nightW: 1,
    keyDir: new Vector3(0, 1, 0),
  };
}

function place(elev: number, az: number, out: Vector3): void {
  const ce = Math.cos(elev);
  out.set(Math.sin(az) * ce, Math.sin(elev), -Math.cos(az) * ce);
}

function arcAzimuth(c: number): number {
  return AZ_BIAS + (c >= 0 ? AZ_EAST : AZ_WEST) * c;
}

/**
 * Fills `out` for a clock time in hours. Both bodies ride one arc: the moon is
 * the sun's position half a day later, so it rises where the sun sets.
 */
export function solarAt(hours: number, out: Solar): void {
  const th = (TAU * (wrapHours(hours) - 6)) / 24; // 0 at 06:00, PI/2 at noon, PI at 18:00
  const s = Math.sin(th);
  const c = Math.cos(th);
  place(MAX_ELEV * s, arcAzimuth(c), out.sunDir);
  place(-MAX_ELEV * s, arcAzimuth(-c), out.moonDir);
  out.sinSun = s;
  out.sunVis = smoothstep(-0.05, 0.03, s);
  out.moonVis = smoothstep(0.03, -0.05, s);
  out.dayW = smoothstep(-0.02, 0.22, s);
  out.nightW = 1 - smoothstep(-0.25, -0.02, s);
  out.duskW = Math.max(0, 1 - out.dayW - out.nightW);
  const keyIsSun = smoothstep(-0.04, 0.08, s);
  out.keyDir.copy(out.sunDir).multiplyScalar(keyIsSun).addScaledVector(out.moonDir, 1 - keyIsSun).normalize();
}
