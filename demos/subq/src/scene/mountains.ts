import * as THREE from 'three';
import type { Environment } from '../environment';

/* ------------------------------------------------------------------ */
/* deterministic value noise                                           */
/* ------------------------------------------------------------------ */

function hash2(ix: number, iy: number, seed: number) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 144665);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function vnoise(x: number, y: number, seed: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

/** sharp-crested multi-fractal in 0..1 */
function ridged(x: number, y: number, seed: number, octaves: number) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    const n = 1 - Math.abs(vnoise(x * freq, y * freq, seed + o * 31) * 2 - 1);
    sum += n * n * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.13;
  }
  return sum / norm;
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------ */
/* layer definition                                                    */
/* ------------------------------------------------------------------ */

interface Peak {
  x: number;
  w: number;
  s: number;
  skew: number;
}

interface LayerCfg {
  z: number;
  depth: number;
  width: number;
  height: number;
  seed: number;
  cols: number;
  rows: number;
  freq: number;
  mix: number;
  shade: number;
  snowline: number;
  peaks: Peak[];
  notches: { x: number; w: number; depth: number }[];
}

interface Layer {
  mesh: THREE.Mesh;
  material: THREE.MeshStandardMaterial;
  mix: number;
  shade: number;
}

const ROCK = new THREE.Color(0.40, 0.37, 0.35);
const SCREE = new THREE.Color(0.56, 0.51, 0.46);
const SNOW = new THREE.Color(0.96, 0.97, 1.0);
const SCRUB = new THREE.Color(0.16, 0.20, 0.14);
const TINT = new THREE.Color();
const WHITE = new THREE.Color(1, 1, 1);

function buildLayer(cfg: LayerCfg, castShadowFree: THREE.Group) {
  const { cols, rows } = cfg;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const z = cfg.z - t * cfg.depth;
    const profile = Math.pow(smoothstep(0, 1, t), 1.1) * (1 - 0.28 * smoothstep(0.8, 1, t));
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * cfg.width;
      const edge = smoothstep(0, 0.12, u) * (1 - smoothstep(0.88, 1, u));

      const n = ridged(x * cfg.freq, z * cfg.freq, cfg.seed, 5);
      const macro = 0.6 + 0.4 * vnoise(x * cfg.freq * 0.16, z * cfg.freq * 0.16, cfg.seed + 91);

      let peak = 0;
      for (const p of cfg.peaks) {
        const d = (x - p.x) / p.w;
        const asym = d < 0 ? Math.abs(d) * p.skew : Math.abs(d);
        peak += p.s * Math.pow(Math.max(0, 1 - asym), 1.9);
      }

      let notch = 1;
      for (const nt of cfg.notches) {
        const d = Math.abs(x - nt.x) / nt.w;
        notch *= 1 - nt.depth * (1 - smoothstep(0, 1, Math.min(1, d)));
      }

      const h = cfg.height * profile * edge * notch * (0.42 + 0.95 * n * macro + 0.9 * peak);
      positions.push(x, h - 1.6, z);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + cols + 2;
      const e = a + cols + 1;
      indices.push(a, b, e, b, d, e);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // vertex colours from height + slope
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const col = new THREE.Color();
  const snowJitter = cfg.snowline * 0.14;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = nrm.getY(i);
    const steep = 1 - smoothstep(0.34, 0.78, ny);
    const grain = 0.85 + 0.3 * vnoise(x * 0.09, z * 0.09, cfg.seed + 5);

    col.copy(ROCK).lerp(SCREE, smoothstep(0.1, 0.6, ny) * grain);
    const snowAmt =
      smoothstep(cfg.snowline - snowJitter, cfg.snowline + snowJitter * 1.6, y) *
      (1 - steep * 0.92) *
      (0.55 + 0.45 * grain);
    if (snowAmt > 0) col.lerp(SNOW, Math.min(1, snowAmt));
    const scrubAmt = (1 - smoothstep(cfg.height * 0.04, cfg.height * 0.28, y)) * 0.75;
    if (scrubAmt > 0) col.lerp(SCRUB, scrubAmt);

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
    flatShading: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = -5;
  castShadowFree.add(mesh);
  return { mesh, material, mix: cfg.mix, shade: cfg.shade } as Layer;
}

export interface Mountains {
  group: THREE.Group;
  update: (env: Environment) => void;
}

export function createMountains(): Mountains {
  const group = new THREE.Group();
  const layers: Layer[] = [];

  const configs: LayerCfg[] = [
    {
      z: -55, depth: 110, width: 460, height: 20, seed: 11, cols: 420, rows: 46, freq: 0.032,
      mix: 0.02, shade: 0.42, snowline: 999,
      peaks: [{ x: -110, w: 70, s: 0.55, skew: 1 }, { x: 130, w: 90, s: 0.4, skew: 1 }],
      notches: [{ x: 6, w: 90, depth: 0.55 }],
    },
    {
      z: -130, depth: 160, width: 620, height: 34, seed: 23, cols: 400, rows: 44, freq: 0.024,
      mix: 0.16, shade: 0.6, snowline: 999,
      peaks: [{ x: -170, w: 90, s: 0.6, skew: 1 }, { x: 160, w: 110, s: 0.7, skew: 1 }],
      notches: [{ x: 0, w: 110, depth: 0.5 }],
    },
    {
      z: -220, depth: 200, width: 820, height: 50, seed: 37, cols: 380, rows: 42, freq: 0.017,
      mix: 0.3, shade: 0.78, snowline: 44,
      peaks: [{ x: -230, w: 110, s: 0.9, skew: 1 }, { x: 190, w: 120, s: 1.0, skew: 1.3 }],
      notches: [{ x: -10, w: 130, depth: 0.45 }],
    },
    {
      z: -330, depth: 250, width: 1080, height: 70, seed: 51, cols: 360, rows: 38, freq: 0.013,
      mix: 0.42, shade: 0.92, snowline: 61,
      peaks: [{ x: 118, w: 120, s: 1.5, skew: 1.55 }, { x: -250, w: 130, s: 0.9, skew: 1 }],
      notches: [{ x: -20, w: 150, depth: 0.38 }],
    },
    {
      z: -470, depth: 330, width: 1500, height: 96, seed: 67, cols: 320, rows: 32, freq: 0.0095,
      mix: 0.55, shade: 1.0, snowline: 84,
      peaks: [{ x: -180, w: 150, s: 1.2, skew: 1.2 }, { x: 320, w: 170, s: 1.0, skew: 1 }],
      notches: [{ x: 0, w: 190, depth: 0.3 }],
    },
  ];

  for (const c of configs) layers.push(buildLayer(c, group));

  // valley floor
  const floorGeo = new THREE.PlaneGeometry(1400, 1100, 90, 64);
  floorGeo.rotateX(-Math.PI / 2);
  const pos = floorGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const roll =
      Math.sin(x * 0.05) * Math.cos(z * 0.04) * 0.22 +
      Math.sin(x * 0.17 + z * 0.09) * 0.08;
    pos.setY(i, roll - Math.max(0, -z - 120) * 0.03);
  }
  const floorColors: number[] = [];
  const fc = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const n = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(x * 0.21 + z * 0.13) * Math.cos(z * 0.07));
    fc.setRGB(n, n, n);
    floorColors.push(fc.r, fc.g, fc.b);
  }
  floorGeo.setAttribute('color', new THREE.Float32BufferAttribute(floorColors, 3));
  floorGeo.computeVertexNormals();
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x101a18, roughness: 1, metalness: 0, vertexColors: true });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.set(0, -0.4, -260);
  floor.receiveShadow = true;
  group.add(floor);

  return {
    group,
    update(env: Environment) {
      for (const l of layers) {
        const m = env.colors.mountain;
        const mx = Math.max(m.r, m.g, m.b, 0.0001);
        const lum = 0.2126 * m.r + 0.7152 * m.g + 0.0722 * m.b;
        const dim = THREE.MathUtils.clamp(lum / 0.26, 0.34, 1.05);
        TINT.setRGB(m.r / mx, m.g / mx, m.b / mx).lerp(WHITE, 0.35);
        l.material.color.copy(TINT).multiplyScalar(l.shade * dim).lerp(env.colors.fog, l.mix);
      }
      floorMat.color.copy(env.colors.ground).multiplyScalar(1.05);
    },
  };
}
