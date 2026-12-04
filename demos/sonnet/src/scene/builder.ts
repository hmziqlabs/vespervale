import { BufferAttribute, BufferGeometry, Vector3 } from 'three';

export type ColorFn = (ringIndex: number, t: number, theta: number) => [number, number, number];

/** Accumulates tubes and arbitrary triangles into one merged, vertex-coloured geometry. */
export class MeshBuilder {
  pos: number[] = [];
  col: number[] = [];
  hollow: number[] = [];
  idx: number[] = [];

  get vertexCount(): number {
    return this.pos.length / 3;
  }

  addVertex(p: Vector3, c: [number, number, number], h = 0): number {
    this.pos.push(p.x, p.y, p.z);
    this.col.push(c[0], c[1], c[2]);
    this.hollow.push(h);
    return this.vertexCount - 1;
  }

  /**
   * Sweep a ring along a polyline (parallel-transport frames). Rings wrap with modulo
   * indexing — no UV seam — so computeVertexNormals() later gives seamless smooth shading.
   */
  addTube(
    pts: Vector3[],
    radii: number[],
    sides: number,
    color: ColorFn,
    bump?: (t: number, theta: number) => number,
    capEnd = true,
  ): void {
    const n = pts.length;
    const base = this.vertexCount;
    const tan = new Vector3();
    const nrm = new Vector3(0, 0, 1);
    const bin = new Vector3();
    const tmp = new Vector3();
    const p = new Vector3();
    for (let i = 0; i < n; i++) {
      if (i === 0) tan.subVectors(pts[1], pts[0]);
      else if (i === n - 1) tan.subVectors(pts[i], pts[i - 1]);
      else tan.subVectors(pts[i + 1], pts[i - 1]);
      tan.normalize();
      if (i === 0) {
        nrm.set(Math.abs(tan.y) > 0.9 ? 1 : 0, Math.abs(tan.y) > 0.9 ? 0 : 1, 0);
      }
      // project previous normal onto the plane perpendicular to the tangent
      nrm.addScaledVector(tan, -nrm.dot(tan)).normalize();
      bin.crossVectors(tan, nrm).normalize();
      const t = i / (n - 1);
      for (let s = 0; s < sides; s++) {
        const th = (s / sides) * Math.PI * 2;
        const r = radii[i] * (bump ? 1 + bump(t, th) : 1);
        tmp.copy(nrm).multiplyScalar(Math.cos(th) * r).addScaledVector(bin, Math.sin(th) * r);
        p.copy(pts[i]).add(tmp);
        this.addVertex(p, color(i, t, th));
      }
    }
    for (let i = 0; i < n - 1; i++) {
      for (let s = 0; s < sides; s++) {
        const s1 = (s + 1) % sides;
        const a = base + i * sides + s;
        const b = base + i * sides + s1;
        const c = base + (i + 1) * sides + s;
        const d = base + (i + 1) * sides + s1;
        this.idx.push(a, b, c, b, d, c);
      }
    }
    if (capEnd) {
      const last = pts[n - 1];
      tan.subVectors(pts[n - 1], pts[n - 2]).normalize();
      p.copy(last).addScaledVector(tan, radii[n - 1] * 0.8);
      const tip = this.addVertex(p, color(n - 1, 1, 0));
      for (let s = 0; s < sides; s++) {
        const s1 = (s + 1) % sides;
        this.idx.push(base + (n - 1) * sides + s, base + (n - 1) * sides + s1, tip);
      }
    }
  }

  /** Ring-stack surface (used for the trunk): rings[j][i] already positioned and coloured. */
  addGrid(rings: Vector3[][], colors: [number, number, number][][], hollow: number[][]): void {
    const base = this.vertexCount;
    const sides = rings[0].length;
    for (let j = 0; j < rings.length; j++) {
      for (let i = 0; i < sides; i++) this.addVertex(rings[j][i], colors[j][i], hollow[j][i]);
    }
    for (let j = 0; j < rings.length - 1; j++) {
      for (let i = 0; i < sides; i++) {
        const i1 = (i + 1) % sides;
        const a = base + j * sides + i;
        const b = base + j * sides + i1;
        const c = base + (j + 1) * sides + i;
        const d = base + (j + 1) * sides + i1;
        this.idx.push(a, b, c, b, d, c);
      }
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.col), 3));
    g.setAttribute('aHollow', new BufferAttribute(new Float32Array(this.hollow), 1));
    g.setIndex(this.vertexCount > 65535 ? new BufferAttribute(new Uint32Array(this.idx), 1) : new BufferAttribute(new Uint16Array(this.idx), 1));
    g.computeVertexNormals();
    return g;
  }
}
