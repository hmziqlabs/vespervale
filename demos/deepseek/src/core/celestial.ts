import { Vector3 } from 'three';

export const SUNRISE = 6.2;
export const SUNSET = 19.2;
export const MOONRISE = 19.6;
export const MOONSET = 8.1;

const DEG = Math.PI / 180;

function direction(azimuthDeg: number, elevationDeg: number, out: Vector3): Vector3 {
  const az = azimuthDeg * DEG;
  const el = elevationDeg * DEG;
  const c = Math.cos(el);
  return out.set(Math.sin(az) * c, Math.sin(el), -Math.cos(az) * c).normalize();
}

/** Sun arc: rises right of the valley, sets left. Visible late into the evening. */
export function sunDirection(hours: number, out: Vector3): Vector3 {
  const p = (hours - SUNRISE) / (SUNSET - SUNRISE);
  const elevation = Math.sin(p * Math.PI) * 42;
  const azimuth = 35 - 70 * p;
  return direction(azimuth, elevation, out);
}

/** Moon shares the sun's arc language, lower and slower. */
export function moonDirection(hours: number, out: Vector3): Vector3 {
  const m = (hours - MOONRISE + 24) % 24;
  const p = m / (MOONSET - MOONRISE + 24);
  const elevation = Math.sin(p * Math.PI) * 16;
  const azimuth = 32 - 64 * p;
  return direction(azimuth, elevation, out);
}

export function phaseLabel(hours: number): string {
  if (hours < 4.6) return 'Deep night';
  if (hours < 5.6) return 'Before dawn';
  if (hours < 6.8) return 'First light';
  if (hours < 10.8) return 'Morning';
  if (hours < 13.6) return 'High day';
  if (hours < 16.6) return 'Late afternoon';
  if (hours < 18.3) return 'Golden hour';
  if (hours < 19.3) return 'Sunset';
  if (hours < 20.2) return 'Blue hour';
  if (hours < 22.5) return 'Nightfall';
  return 'Deep night';
}

export function formatTime(hours: number): string {
  const total = Math.round((((hours % 24) + 24) % 24) * 60);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}
