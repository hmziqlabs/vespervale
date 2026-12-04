import { BufferGeometry, Color, Euler, Float32BufferAttribute, Matrix4, Quaternion, Vector3 } from 'three';
import { smoothstep, TAU } from '../core/math';
import { vnoise } from '../core/noise';
import { between, makeRng } from '../core/rng';

type Paint = (x: number, y: number, z: number, nx: number, nz: number, out: Color) => void;

/** Accumulates swept tubes into one indexed mesh. Winding is chosen so normals face outward. */
export class TubeBuilder {
  readonly pos: number[] = [];
  readonly col: number[] = [];
  readonly idx: number[] = [];
  private readonly tmpC = new Color();

  constructor(private readonly paint: Paint, private readonly noiseSeed: number) {}

  addTube(pts: Vector3[], rads: number[], radial: number): void {
    const n = pts.length;
    if (n < 2) return;
    const base = this.pos.length / 3;
    const t0 = new Vector3().subVectors(pts[1], pts[0]).normalize();
    const ref = Math.abs(t0.y) < 0.95 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const N = new Vector3().crossVectors(ref, t0).normalize();
    const T = new Vector3();
    const B = new Vector3();
    for (let i = 0; i < n; i++) {
      if (i === 0) T.subVectors(pts[1], pts[0]);
      else if (i === n - 1) T.subVectors(pts[n - 1], pts[n - 2]);
      else T.subVectors(pts[i + 1], pts[i - 1]);
      T.normalize();
      N.addScaledVector(T, -N.dot(T)).normalize(); // parallel transport keeps the frame from twisting
      B.crossVectors(T, N);
      const c = pts[i];
      for (let j = 0; j <= radial; j++) {
        const a = (j / radial) * TAU;
        const cs = Math.cos(a);
        const sn = Math.sin(a);
        const ox = N.x * cs + B.x * sn;
        const oy = N.y * cs + B.y * sn;
        const oz = N.z * cs + B.z * sn;
        // Bark bumps keyed to the angle, so the seam closes exactly.
        const bump = 1 + (vnoise(c.x * 1.3 + cs * 0.9, c.y * 1.1 + sn * 0.9, c.z * 1.3 + i * 0.05, this.noiseSeed) - 0.5) * 0.16;
        const r = rads[i] * bump;
        const px = c.x + ox * r;
        const py = c.y + oy * r;
        const pz = c.z + oz * r;
        this.pos.push(px, py, pz);
        this.paint(px, py, pz, ox, oz, this.tmpC);
        this.col.push(this.tmpC.r, this.tmpC.g, this.tmpC.b);
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < radial; j++) {
        const a0 = base + i * (radial + 1) + j;
        const a1 = a0 + 1;
        const b0 = a0 + radial + 1;
        const b1 = b0 + 1;
        this.idx.push(a0, a1, b0, a1, b1, b0);
      }
    }
  }

  toGeometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
}

export interface TreeBlueprint {
  readonly bark: BufferGeometry;
  readonly leafMatrices: Matrix4[];
  readonly lanterns: Vector3[];
  readonly hollow: Vector3;
  readonly hollowSize: { w: number; h: number };
  readonly crown: { x: number; y: number; z: number; r: number };
  readonly log: BufferGeometry;
}

const RINGS = [18, 12, 9, 7, 5];
const RADIAL = [12, 10, 9, 8, 6];
const KIDS = [6, 4, 3, 3];
const DEPTH_MAX = 4;
const LANTERN_COUNT = 9;

/** Rotate v about unit axis k by angle a (Rodrigues). Requires k perpendicular to v. */
function rotateAbout(v: Vector3, k: Vector3, a: number): Vector3 {
  const kv = new Vector3().crossVectors(k, v);
  return new Vector3().copy(v).multiplyScalar(Math.cos(a)).addScaledVector(kv, Math.sin(a));
}

/**
 * The Hollow Tree: a swept trunk with buttress roots, a recursive crown of
 * four branching levels, leaf clusters at the twig tips, lanterns on cables,
 * and a dark hollow on the camera-facing side.
 */
export function buildTree(seed: number): TreeBlueprint {
  const rng = makeRng(seed);
  const DARK = new Color('#3f352b');
  const LIGHT = new Color('#8a7b66');
  const MOSS = new Color('#5d7a3b');
  const LICHEN = new Color('#b3bba2');
  const paint: Paint = (x, y, z, nx, nz, out) => {
    const n1 = vnoise(x * 0.7, y * 0.35, z * 0.7, seed + 5);
    const crev = vnoise(x * 3.1, y * 2.2, z * 3.1, seed + 9);
    out.copy(DARK).lerp(LIGHT, smoothstep(0.3, 0.75, n1));
    out.multiplyScalar(0.72 + 0.4 * crev);
    const moss = smoothstep(0.6, 0.85, vnoise(x * 0.9, y * 0.5, z * 0.9, seed + 3)) * smoothstep(0.1, -0.6, nz) * smoothstep(9, 2, y);
    out.lerp(MOSS, moss * 0.8);
    const lich = smoothstep(0.7, 0.8, vnoise(x * 2.2, y * 2.2, z * 2.2, seed + 11));
    out.lerp(LICHEN, lich * 0.5);
    void nx;
  };
  const builder = new TubeBuilder(paint, seed);
  const tips: Vector3[] = [];
  const midLimbs: Vector3[] = [];
  const depth2Ends: Vector3[] = [];
  let trunkPts: Vector3[] = [];
  let trunkRads: number[] = [];

  const grow = (origin: Vector3, dir: Vector3, len: number, r0: number, depth: number): void => {
    const segs = RINGS[depth];
    const drift = new Vector3(rng() - 0.5, 0, rng() - 0.5).normalize().multiplyScalar(len * (depth === 0 ? 0.05 : 0.16) * (0.4 + rng()));
    const droop = depth === 0 ? 0 : -len * 0.1 * (depth / DEPTH_MAX);
    const pts: Vector3[] = [];
    const rads: number[] = [];
    for (let k = 0; k <= segs; k++) {
      const s = k / segs;
      const p = origin.clone().addScaledVector(dir, len * s);
      p.addScaledVector(drift, s * s);
      p.y += droop * s * s;
      p.x += (vnoise(s * 3 + depth, origin.x * 0.4, origin.z * 0.4, seed + 1) - 0.5) * len * 0.05 * s;
      p.z += (vnoise(s * 3 + depth, origin.z * 0.4 + 9, origin.x * 0.4, seed + 2) - 0.5) * len * 0.05 * s;
      pts.push(p);
      let r = r0 * (1 - 0.82 * Math.pow(s, depth === 0 ? 0.9 : 0.75));
      if (depth === 0) r *= 1 + 0.9 * Math.exp(-s * 13);
      rads.push(Math.max(r, 0.035));
    }
    builder.addTube(pts, rads, RADIAL[depth]);
    if (depth === 0) {
      trunkPts = pts;
      trunkRads = rads;
    }
    const end = pts[segs];
    if (depth === DEPTH_MAX) {
      tips.push(end);
      return;
    }
    if (depth === 2) depth2Ends.push(end);
    if (depth === 3) midLimbs.push(pts[Math.floor(segs / 2)]);
    const kids = KIDS[depth];
    for (let i = 0; i < kids; i++) {
      const s = 0.3 + 0.68 * ((i + 0.2 + rng() * 0.6) / kids);
      const at = pts[Math.min(segs, Math.round(s * segs))];
      const axis = new Vector3().crossVectors(dir, new Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5)).normalize();
      const angle = between(rng, 0.45, 1.05) * (rng() < 0.5 ? -1 : 1);
      const childDir = rotateAbout(dir, axis, angle);
      childDir.y += depth <= 1 ? 0.2 : 0.05;
      childDir.normalize();
      grow(at, childDir, len * between(rng, 0.58, 0.72), r0 * 0.6, depth + 1);
    }
  };

  grow(new Vector3(0, 0, 0), new Vector3(0.03, 1, 0.02).normalize(), 15.5, 2.9, 0);

  // Buttress roots: short, half-buried tubes that flare out from the base.
  const rootBuilder = new TubeBuilder(paint, seed + 7);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + between(rng, -0.3, 0.3);
    const dir = new Vector3(Math.cos(a), -0.25, Math.sin(a)).normalize();
    const pts: Vector3[] = [];
    const rads: number[] = [];
    for (let k = 0; k <= 6; k++) {
      const s = k / 6;
      pts.push(dir.clone().multiplyScalar(3.6 * s).add(new Vector3(0, -0.35 * s, 0)));
      rads.push(Math.max(0.9 * (1 - 0.8 * s), 0.05));
    }
    rootBuilder.addTube(pts, rads, 6);
  }
  const rootGeo = rootBuilder.toGeometry();

  // Leaves: a cluster at every twig tip, a few more mid-crown.
  const leafMatrices: Matrix4[] = [];
  const m = new Matrix4();
  const q = new Quaternion();
  const e = new Euler();
  const sc = new Vector3();
  const place = (p: Vector3, spread: number, count: number): void => {
    for (let i = 0; i < count; i++) {
      const off = new Vector3((rng() - 0.5) * spread, (rng() - 0.4) * spread * 0.8, (rng() - 0.5) * spread);
      e.set(rng() * TAU, rng() * TAU, rng() * TAU);
      q.setFromEuler(e);
      const s = between(rng, 0.55, 1.05);
      m.compose(new Vector3().copy(p).add(off), q, sc.set(s, s, s));
      leafMatrices.push(m.clone());
    }
  };
  for (const t of tips) place(t, 2.2, 7);
  for (const t of midLimbs) place(t, 2.6, 3);

  // Lanterns hang from depth-2 limb ends on thin cables.
  const lanternPool = depth2Ends.slice();
  const lanterns: Vector3[] = [];
  while (lanterns.length < LANTERN_COUNT && lanternPool.length > 0) {
    const i = Math.floor(rng() * lanternPool.length);
    const anchor = lanternPool.splice(i, 1)[0];
    const lantern = new Vector3(anchor.x + (rng() - 0.5) * 0.6, anchor.y - 1.5, anchor.z + (rng() - 0.5) * 0.6);
    lanterns.push(lantern);
    builder.addTube([anchor.clone(), lantern.clone().add(new Vector3(0, 0.22, 0))], [0.03, 0.03], 4);
  }

  // Hollow: a dark opening on the trunk, facing +z (toward the default camera).
  const hk = Math.min(trunkPts.length - 1, Math.round(0.27 * RINGS[0]));
  const hp = trunkPts[hk];
  const hr = trunkRads[hk];
  const hollow = new Vector3(hp.x, hp.y, hp.z + hr * 0.9);

  // Fallen log on the ground beside the path.
  const logBuilder = new TubeBuilder(paint, seed + 13);
  const logPts: Vector3[] = [];
  const logRads: number[] = [];
  for (let k = 0; k <= 8; k++) {
    const s = k / 8;
    logPts.push(new Vector3(6.2 + s * 3.6, 0.38 + Math.sin(s * 3) * 0.05, 5.4 + s * 3.9));
    logRads.push(0.42 * (1 - 0.15 * s));
  }
  logBuilder.addTube(logPts, logRads, 8);

  let cx = 0, cy = 0, cz = 0;
  for (const t of tips) {
    cx += t.x;
    cy += t.y;
    cz += t.z;
  }
  const tn = Math.max(1, tips.length);
  const center = { x: cx / tn, y: cy / tn, z: cz / tn };
  let radius = 0;
  for (const t of tips) radius = Math.max(radius, Math.hypot(t.x - center.x, t.y - center.y, t.z - center.z));

  // Merge trunk and roots into one bark mesh (roots share the paint function).
  const barkGeo = builder.toGeometry();
  const allPos = Float32Array.from([...barkGeo.attributes.position.array as Float32Array, ...rootGeo.attributes.position.array as Float32Array]);
  const allCol = Float32Array.from([...barkGeo.attributes.color.array as Float32Array, ...rootGeo.attributes.color.array as Float32Array]);
  const rootOffset = barkGeo.attributes.position.count;
  const rootIdx = (rootGeo.index?.array ?? []) as ArrayLike<number>;
  const allIdx: number[] = Array.from(barkGeo.index?.array ?? []);
  for (let i = 0; i < rootIdx.length; i++) allIdx.push(rootIdx[i] + rootOffset);
  const bark = new BufferGeometry();
  bark.setAttribute('position', new Float32BufferAttribute(allPos, 3));
  bark.setAttribute('color', new Float32BufferAttribute(allCol, 3));
  bark.setIndex(allIdx);
  bark.computeVertexNormals();

  return {
    bark,
    leafMatrices,
    lanterns,
    hollow,
    hollowSize: { w: hr * 1.7, h: hr * 2.4 },
    crown: { x: center.x, y: center.y, z: center.z, r: radius },
    log: logBuilder.toGeometry(),
  };
}
