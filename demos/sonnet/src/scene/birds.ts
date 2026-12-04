import { InstancedBufferAttribute, InstancedMesh, BufferGeometry, Float32BufferAttribute, Matrix4, ShaderMaterial, Vector3, Color } from 'three';
import { ATMO_HEADER, AtmosphereUniforms } from './atmosphere';
import { EnvState } from './environment';
import { clamp, lerp, rng, smoothstep } from './util';

const FLOCK = 22;
const SOLO = 2;
const ROOST = 8;
const TOTAL = FLOCK + SOLO + ROOST;

function birdGeometry(): BufferGeometry {
  // x spans the wings, z is the nose direction. aWing = 0 at the body, 1 at the tip.
  const v: number[] = [];
  const w: number[] = [];
  const idx: number[] = [];
  const add = (x: number, y: number, z: number, wing: number): number => {
    v.push(x, y, z);
    w.push(wing);
    return v.length / 3 - 1;
  };
  const nose = add(0, 0, 0.5, 0);
  const tail = add(0, 0, -0.42, 0);
  const sl = add(-0.1, 0.02, 0.05, 0);
  const sr = add(0.1, 0.02, 0.05, 0);
  idx.push(nose, sl, sr, tail, sr, sl, nose, tail, sl, nose, sr, tail);
  for (const s of [-1, 1]) {
    const f = add(s * 0.09, 0, 0.22, 0.02);
    const b = add(s * 0.09, 0, -0.16, 0.02);
    const mf = add(s * 0.6, 0.02, 0.2, 0.55);
    const mb = add(s * 0.55, 0.02, -0.26, 0.55);
    const tip = add(s * 1.15, 0.04, -0.12, 1);
    if (s < 0) idx.push(f, b, mf, b, mb, mf, mf, mb, tip, f, mf, b, b, mb, mf, mf, tip, mb);
    else idx.push(f, mf, b, b, mf, mb, mf, tip, mb, f, b, mf, b, mf, mb, mf, mb, tip);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(v, 3));
  g.setAttribute('aWing', new Float32BufferAttribute(w, 1));
  g.setIndex(idx);
  return g;
}

interface Solo {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  rz: number;
  w: number;
  phase: number;
  size: number;
}

/** A looping V-formation flock, two close solo passes, and a handful of roosting birds that flush from the canopy. */
export class Birds {
  readonly mesh: InstancedMesh;
  private readonly mat: ShaderMaterial;
  private readonly phase = new Float32Array(TOTAL);
  private readonly hash = new Float32Array(TOTAL);
  private readonly m = new Matrix4();
  private readonly right = new Vector3();
  private readonly upv = new Vector3();
  private readonly fwd = new Vector3();
  private readonly tmp = new Vector3();
  private readonly color = new Color();
  private scare = 0;
  private roostT = -1;
  private readonly roostOrigin = new Vector3();
  private readonly solos: Solo[] = [
    { cx: 6, cy: 15, cz: -42, rx: 50, rz: 26, w: 0.105, phase: 1.2, size: 1.3 },
    { cx: -8, cy: 19, cz: -55, rx: 58, rz: 30, w: -0.075, phase: 4.0, size: 1.6 },
  ];
  private s = 0;
  private flapClock = 0;

  constructor(atmo: AtmosphereUniforms) {
    const r = rng(31);
    for (let i = 0; i < TOTAL; i++) {
      this.phase[i] = r() * 6.28;
      this.hash[i] = r();
    }
    const g = birdGeometry();
    g.setAttribute('aPhase', new InstancedBufferAttribute(this.phase, 1));
    this.mat = new ShaderMaterial({
      uniforms: { ...atmo, uBirdCol: { value: new Color(0x0c0e12) }, uFlap: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aWing; attribute float aPhase;
        uniform float uFlap;
        varying vec3 vWorld; varying float vShade;
        void main(){
          vec3 p = position;
          float f = sin(uFlap * 1.0 + aPhase);
          float amp = aWing * aWing;
          p.y += f * amp * 0.62 + abs(position.x) * 0.06;
          p.z -= abs(f) * aWing * 0.08;
          p.x *= 1.0 - 0.18 * (f * 0.5 + 0.5) * aWing;
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vWorld = w.xyz;
          vShade = 0.5 + 0.5 * f;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uBirdCol;
        varying vec3 vWorld; varying float vShade;
        ${ATMO_HEADER}
        void main(){
          vec3 col = uBirdCol * (0.85 + 0.3 * vShade);
          gl_FragColor = vec4(applyAtmo(col, vWorld), 1.0);
        }`,
      side: 2,
    });
    this.mesh = new InstancedMesh(g, this.mat, TOTAL);
    this.mesh.frustumCulled = false;
    this.mesh.count = TOTAL;
  }

  /** Flush the roosting birds out of the canopy and spook the flock. */
  startle(origin: Vector3): void {
    this.scare = 1;
    this.roostT = 0;
    this.roostOrigin.copy(origin);
  }

  private place(i: number, px: number, py: number, pz: number, vx: number, vy: number, vz: number, roll: number, size: number, vis: number): void {
    const m = this.m;
    this.fwd.set(vx, vy, vz).normalize();
    this.right.set(0, 1, 0).cross(this.fwd);
    if (this.right.lengthSq() < 1e-6) this.right.set(1, 0, 0);
    this.right.normalize();
    this.upv.crossVectors(this.fwd, this.right);
    const c = Math.cos(roll);
    const s = Math.sin(roll);
    this.tmp.copy(this.right).multiplyScalar(c).addScaledVector(this.upv, s);
    this.upv.multiplyScalar(c).addScaledVector(this.right, -s);
    this.right.copy(this.tmp);
    const k = size * vis;
    m.set(
      this.right.x * k, this.upv.x * k, this.fwd.x * k, px,
      this.right.y * k, this.upv.y * k, this.fwd.y * k, py,
      this.right.z * k, this.upv.z * k, this.fwd.z * k, pz,
      0, 0, 0, 1,
    );
    this.mesh.setMatrixAt(i, m);
  }

  update(dt: number, time: number, env: EnvState, reduced: boolean): void {
    const calm = reduced ? 0.45 : 1;
    this.scare = Math.max(0, this.scare - dt / 7);
    const sc = this.scare;
    const scEase = sc * sc * (3 - 2 * sc);
    this.s += dt * 0.115 * calm * (1 + 1.4 * scEase);
    this.flapClock += dt * (9.5 + 6 * scEase) * (reduced ? 0.7 : 1);
    this.mat.uniforms.uFlap.value = this.flapClock;
    // birds roost at night: each one decides for itself when to fade
    const nightFade = 1 - smoothstep(0.35, 0.92, env.night);
    // silhouettes: dark slate tinted with the horizon so they sit *in* the sky
    this.color.copy(env.horizon).multiplyScalar(0.12);
    this.color.r += 0.006;
    this.color.g += 0.008;
    this.color.b += 0.012;
    (this.mat.uniforms.uBirdCol.value as Color).copy(this.color);

    // ---- flock on a banked ellipse, rank-ordered V behind the leader
    const cx = 6;
    const cz = -52;
    const rx = 72;
    const rz = 40;
    for (let i = 0; i < FLOCK; i++) {
      const rank = i === 0 ? 0 : Math.ceil(i / 2);
      const side = i === 0 ? 0 : i % 2 ? -1 : 1;
      const lag = rank * 0.0105 + (this.hash[i] - 0.5) * 0.004;
      const spread = 1 + 2.4 * scEase;
      const sp = this.s - lag * spread;
      const co = Math.cos(sp);
      const si = Math.sin(sp);
      const x = cx + co * rx;
      const z = cz + si * rz;
      const y = 14 + (-z) * 0.1 + 3.2 * Math.sin(sp * 2 + 0.7) + 5.5 * scEase + Math.sin(time * 0.6 + i) * 0.35;
      // tangent and lateral offset
      const tx = -si * rx;
      const tz = co * rz;
      const tl = Math.hypot(tx, tz);
      const nx = -tz / tl;
      const nz = tx / tl;
      const off = side * rank * 1.55 * spread + Math.sin(time * 0.5 + i * 1.7) * 0.5;
      const turn = (-co * rx * si * rz + si * rx * co * rz) / (tl * tl); // curvature proxy
      const roll = clamp(-turn * 55, -0.5, 0.5) + Math.sin(time * 0.9 + i * 2) * 0.07;
      const dy = 3.2 * 2 * Math.cos(sp * 2 + 0.7) * 0.1;
      const vis = clamp((nightFade - (i / FLOCK) * 0.9) * 5, 0, 1);
      this.place(i, x + nx * off, y, z + nz * off, tx / tl, dy, tz / tl, roll, 1.05 + this.hash[i] * 0.25, vis);
    }

    // ---- two close passes for scale
    for (let k = 0; k < SOLO; k++) {
      const so = this.solos[k];
      const a = so.phase + time * so.w * calm * (1 + 0.8 * scEase);
      const co = Math.cos(a);
      const si = Math.sin(a);
      const x = so.cx + co * so.rx;
      const z = so.cz + si * so.rz;
      const y = so.cy + Math.sin(a * 2.0) * 2.2 + 3 * scEase;
      const sgn = Math.sign(so.w);
      const tx = -si * so.rx * sgn;
      const tz = co * so.rz * sgn;
      const roll = -0.35 * sgn * Math.cos(a * 0 + 1) + Math.sin(time * 0.7 + k) * 0.08;
      const vis = clamp((nightFade - 0.1 - k * 0.15) * 5, 0, 1);
      this.place(FLOCK + k, x, y, z, tx, Math.cos(a * 2.0) * 0.35, tz, roll, so.size, vis);
    }

    // ---- roost birds: only visible while flushing out of the canopy
    if (this.roostT >= 0) this.roostT += dt;
    for (let k = 0; k < ROOST; k++) {
      const i = FLOCK + SOLO + k;
      const rt = this.roostT - k * 0.07;
      if (this.roostT < 0 || rt < 0 || rt > 9) {
        this.place(i, 0, -50, 0, 0, 0, 1, 0, 1, 0);
        continue;
      }
      const ang = this.hash[i] * 6.28 + k;
      const dirx = Math.cos(ang) * 0.9 + 0.5;
      const dirz = Math.sin(ang) * 0.6 - 0.35;
      const speed = 6.5 + this.hash[i] * 3;
      const e = 1 - Math.exp(-rt * 0.9);
      const x = this.roostOrigin.x + dirx * speed * (rt * 0.8 + e * 3);
      const z = this.roostOrigin.z + dirz * speed * (rt * 0.8 + e * 3);
      const y = this.roostOrigin.y + 3 + rt * 3.0 + e * 7 + Math.sin(rt * 2.5 + k) * 0.5;
      const fade = smoothstep(0, 0.25, rt) * (1 - smoothstep(6.5, 9, rt));
      this.place(i, x, y, z, dirx * speed, 3 + e * 2, dirz * speed, Math.sin(rt * 3 + k) * 0.35, lerp(0.8, 1.3, this.hash[i]), fade);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
