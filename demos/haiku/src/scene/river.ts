import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, Scene, ShaderMaterial, Vector3 } from 'three';
import { WATER_FRAG, WATER_VERT } from '../shaders/water';
import type { Atmosphere } from '../core/palette';
import type { Solar } from '../core/solar';
import { RIVER_SAMPLES, riverFrame, WATER_Y } from './geography';

export interface River {
  readonly mesh: Mesh;
  update(atmo: Atmosphere, solar: Solar, elapsed: number, camera: Vector3, motion: number): void;
}

/** A ribbon along the centreline. Three columns per row (bank, centre, bank) give a depth-based colour and bank foam. */
function buildRibbon(): BufferGeometry {
  const pos: number[] = [];
  const bank: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= RIVER_SAMPLES; i++) {
    const f = riverFrame(i / RIVER_SAMPLES);
    const half = f.halfWidth * 1.06;
    pos.push(f.x + f.nx * half, WATER_Y, f.z + f.nz * half);
    bank.push(1);
    pos.push(f.x, WATER_Y, f.z);
    bank.push(0);
    pos.push(f.x - f.nx * half, WATER_Y, f.z - f.nz * half);
    bank.push(1);
  }
  for (let i = 0; i < RIVER_SAMPLES; i++) {
    const l0 = i * 3, c0 = l0 + 1, r0 = l0 + 2;
    const l1 = l0 + 3, c1 = l1 + 1, r1 = l1 + 2;
    idx.push(l0, c0, l1, c0, c1, l1);
    idx.push(c0, r0, c1, r0, r1, c1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aBank', new Float32BufferAttribute(bank, 1));
  g.setIndex(idx);
  return g;
}

export function createRiver(scene: Scene): River {
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMotion: { value: 1 },
      uCamPos: { value: new Vector3() },
      uSunDir: { value: new Vector3(0, 1, 0) },
      uSunCol: { value: new Color() },
      uSunVis: { value: 0 },
      uMoonDir: { value: new Vector3(0, 1, 0) },
      uMoonCol: { value: new Color() },
      uMoonVis: { value: 0 },
      uHorizon: { value: new Color() },
      uZenith: { value: new Color() },
      uShallow: { value: new Color() },
      uDeep: { value: new Color() },
      uFoam: { value: new Color() },
      uFogColor: { value: new Color() },
      uFogNear: { value: 90 },
      uFogFar: { value: 520 },
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    side: DoubleSide,
  });
  const mesh = new Mesh(buildRibbon(), material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  return {
    mesh,
    update(atmo, solar, elapsed, camera, motion) {
      const u = material.uniforms;
      u.uTime.value = elapsed;
      u.uMotion.value = motion;
      (u.uCamPos.value as Vector3).copy(camera);
      (u.uSunDir.value as Vector3).copy(solar.sunDir);
      (u.uSunCol.value as Color).copy(atmo.sunHDR);
      u.uSunVis.value = solar.sunVis;
      (u.uMoonDir.value as Vector3).copy(solar.moonDir);
      (u.uMoonCol.value as Color).copy(atmo.moonHDR);
      u.uMoonVis.value = solar.moonVis;
      (u.uHorizon.value as Color).copy(atmo.c.horizon);
      (u.uZenith.value as Color).copy(atmo.c.zenith);
      (u.uShallow.value as Color).copy(atmo.c.waterShallow);
      (u.uDeep.value as Color).copy(atmo.c.waterDeep);
      (u.uFoam.value as Color).copy(atmo.c.foam);
      (u.uFogColor.value as Color).copy(atmo.c.haze);
    },
  };
}
