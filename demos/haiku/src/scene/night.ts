import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Points, Scene, ShaderMaterial, Vector3 } from 'three';
import { FIREFLY_FRAG, FIREFLY_VERT, GLOW_FRAG, GLOW_VERT } from '../shaders/fx';
import { between, makeRng } from '../core/rng';
import type { Atmosphere } from '../core/palette';

const FIREFLIES = 260;

export interface Night {
  update(atmo: Atmosphere, elapsed: number, burst: number, flare: number, pixelScale: number, density: number): void;
}

/** Fireflies over the meadow, and soft glows at the lanterns and the hollow. */
export function createNight(scene: Scene, lanterns: Vector3[], hollow: Vector3, crown: Vector3): Night {
  const rng = makeRng(991);
  const pos = new Float32Array(FIREFLIES * 3);
  const data = new Float32Array(FIREFLIES * 4);
  for (let i = 0; i < FIREFLIES; i++) {
    pos[i * 3] = between(rng, -44, 36);
    pos[i * 3 + 1] = between(rng, 0.6, 5.2);
    pos[i * 3 + 2] = between(rng, -46, 16);
    data[i * 4] = rng();
    data[i * 4 + 1] = between(rng, 0.5, 1.1);
    data[i * 4 + 2] = 0;
    data[i * 4 + 3] = between(rng, 0.6, 1.5);
  }
  const fGeo = new BufferGeometry();
  fGeo.setAttribute('position', new BufferAttribute(pos, 3));
  fGeo.setAttribute('aData', new BufferAttribute(data, 4));
  const fMat = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAmt: { value: 0 },
      uPixel: { value: 1 },
      uBurst: { value: 0 },
      uOrigin: { value: crown.clone() },
    },
    vertexShader: FIREFLY_VERT,
    fragmentShader: FIREFLY_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const fireflies = new Points(fGeo, fMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  const glowPts = [...lanterns, hollow];
  const gPos = new Float32Array(glowPts.length * 3);
  const gSize = new Float32Array(glowPts.length);
  glowPts.forEach((p, i) => {
    gPos[i * 3] = p.x;
    gPos[i * 3 + 1] = p.y;
    gPos[i * 3 + 2] = p.z;
    gSize[i] = i === glowPts.length - 1 ? 16 : 4.2;
  });
  const gGeo = new BufferGeometry();
  gGeo.setAttribute('position', new BufferAttribute(gPos, 3));
  gGeo.setAttribute('aSize', new BufferAttribute(gSize, 1));
  const gMat = new ShaderMaterial({
    uniforms: { uPixel: { value: 1 }, uGlow: { value: 0 }, uColor: { value: new Color('#ffb866') } },
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const glows = new Points(gGeo, gMat);
  glows.frustumCulled = false;
  scene.add(glows);

  return {
    update(atmo, elapsed, burst, flare, pixelScale, density) {
      fMat.uniforms.uTime.value = elapsed;
      fMat.uniforms.uAmt.value = atmo.fireflyAmount;
      fMat.uniforms.uPixel.value = pixelScale;
      fMat.uniforms.uBurst.value = burst;
      fGeo.setDrawRange(0, Math.max(1, Math.round(FIREFLIES * density)));
      gMat.uniforms.uPixel.value = pixelScale;
      gMat.uniforms.uGlow.value = Math.min(1.6, atmo.lanternAmount * 0.9 + flare * 0.9);
      (gMat.uniforms.uColor.value as Color).copy(atmo.c.lantern);
      fireflies.visible = atmo.fireflyAmount > 0.01;
    },
  };
}
