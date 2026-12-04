import { BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedMesh, Matrix4, Scene, ShaderMaterial, Vector3 } from 'three';
import { BIRD_FRAG, BIRD_VERT } from '../shaders/fx';
import type { Atmosphere } from '../core/palette';

const COUNT = 22;
const CLOSE = 2;
const FLOCK_CENTER = new Vector3(-10, 44, -150);
const DAY_INK = new Color('#2a302d');
const DUSK_INK = new Color('#3c2b3a');
const NIGHT_INK = new Color('#0b1320');

/** One bird: a slim body and two flat wings. Wing tips are flagged so the vertex shader can flap them. */
function birdGeometry(): BufferGeometry {
  const pos: number[] = [];
  const tip: number[] = [];
  const side: number[] = [];
  const idx: number[] = [];
  const v = (x: number, y: number, z: number, t: number, s: number): number => {
    pos.push(x, y, z);
    tip.push(t);
    side.push(s);
    return pos.length / 3 - 1;
  };
  const n0 = v(0, 0.02, 0.55, 0, 0);
  const n1 = v(0.07, 0, -0.1, 0, 0);
  const n2 = v(0, 0, -0.45, 0, 0);
  const n3 = v(-0.07, 0, -0.1, 0, 0);
  idx.push(n0, n1, n2, n0, n2, n3);
  for (const s of [-1, 1]) {
    const rf = v(0, 0, 0.22, 0, s);
    const tp = v(s * 1.05, 0, -0.02, 1, s);
    const rb = v(0, 0, -0.28, 0, s);
    idx.push(rf, tp, rb);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aTip', new BufferAttribute(new Float32Array(tip), 1));
  g.setAttribute('aSide', new BufferAttribute(new Float32Array(side), 1));
  g.setIndex(idx);
  return g;
}

export interface Birds {
  update(atmo: Atmosphere, solar: { keyDir: Vector3 }, elapsed: number, burst: number): void;
}

/** A flock looping over the valley, plus two larger birds that pass closer to the camera. */
export function createBirds(scene: Scene): Birds {
  const material = new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFlapRate: { value: 7.2 },
      uColor: { value: DAY_INK.clone() },
      uFogColor: { value: new Color() },
    },
    vertexShader: BIRD_VERT,
    fragmentShader: BIRD_FRAG,
    side: DoubleSide,
  });
  const mesh = new InstancedMesh(birdGeometry(), material, COUNT);
  mesh.frustumCulled = false;
  scene.add(mesh);

  const m = new Matrix4();
  const p = new Vector3();
  const q = new Vector3();
  const f = new Vector3();
  const x = new Vector3();
  const y = new Vector3();
  const up = new Vector3(0, 1, 0);
  const tmp = new Vector3();

  const leader = (t: number, spread: number, lift: number, out: Vector3): Vector3 =>
    out.set(
      FLOCK_CENTER.x + Math.cos(t) * 118 * spread + Math.sin(t * 2.3) * 12,
      FLOCK_CENTER.y + Math.sin(t * 1.3 + 0.6) * 5 + lift,
      FLOCK_CENTER.z + Math.sin(t) * 36 * spread + Math.cos(t * 1.7) * 7,
    );

  const closer = (t: number, out: Vector3): Vector3 =>
    out.set(14 + Math.cos(t * 0.9) * 48, 24 + Math.sin(t * 1.1) * 4, -41 + Math.sin(t * 0.9) * 11);

  /** Writes a bird matrix from a position, a forward direction, a bank angle and a scale. */
  const writeBird = (i: number, pos: Vector3, fwd: Vector3, bank: number, scale: number): void => {
    f.copy(fwd).normalize();
    x.crossVectors(up, f).normalize();
    y.crossVectors(f, x);
    const cb = Math.cos(bank);
    const sb = Math.sin(bank);
    tmp.copy(x).multiplyScalar(cb).addScaledVector(y, sb).multiplyScalar(scale);
    q.copy(y).multiplyScalar(cb).addScaledVector(x, -sb).multiplyScalar(scale);
    const z = f.clone().multiplyScalar(scale);
    m.makeBasis(tmp, q, z);
    m.setPosition(pos.x, pos.y, pos.z);
    mesh.setMatrixAt(i, m);
  };

  return {
    update(atmo, _solar, elapsed, burst) {
      const nightAmt = atmo.nightAmount;
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uFogColor.value = atmo.c.haze;
      (material.uniforms.uColor.value as Color).copy(DAY_INK).lerp(DUSK_INK, atmo.duskAmount).lerp(NIGHT_INK, nightAmt);

      const t = elapsed * 0.085;
      const spread = 1 + 0.55 * burst;
      const lift = 14 * burst;
      const visible = Math.round(COUNT - (COUNT - 6) * nightAmt);

      for (let i = 0; i < CLOSE; i++) {
        const tt = elapsed * 0.2 + i * 0.9;
        const a = closer(tt, p);
        const b = closer(tt + 0.02, q);
        writeBird(i, a, tmp.subVectors(b, a), Math.sin(elapsed * 0.7 + i) * 0.2, 1.8 * (visible > i ? 1 : 0));
      }
      for (let i = CLOSE; i < COUNT; i++) {
        const k = i - CLOSE;
        const row = 1 + Math.floor(k / 2);
        const side = k % 2 === 0 ? -1 : 1;
        const lag = k * 0.02;
        const a = leader(t - lag, spread, lift, p);
        const b = leader(t - lag + 0.01, spread, lift, q);
        const fwd = f.subVectors(b, a).clone();
        const right = new Vector3().crossVectors(fwd, up).normalize();
        const place = new Vector3().copy(a)
          .addScaledVector(right, side * row * 2.1 * spread)
          .addScaledVector(fwd.clone().normalize(), -row * 1.4)
          .addScaledVector(up, row * 0.25 + Math.sin(elapsed * 0.9 + k) * 0.25);
        const bank = Math.sin(t * 6 + k * 0.3) * 0.22;
        writeBird(i, place, fwd, bank, k < visible - CLOSE ? 0.9 : 0);
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
