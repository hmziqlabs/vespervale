import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Points,
  Quaternion,
  TorusGeometry,
  Vector3
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2, mulberry32, noise2, smoothstep } from '../core/noise';
import { terrainHeight, TREE_POSITION } from '../core/landscape';
import { createLanternGlowMaterial } from '../shaders/glow';
import { createOpeningMaterial } from '../shaders/opening';

const UP = new Vector3(0, 1, 0);

const barkDark = new Color('#2f261e');
const barkMid = new Color('#544332');
const barkLight = new Color('#756048');
const moss = new Color('#4f5b39');

const leafColors = [
  '#607346', '#748355', '#50653d', '#84905f', '#465c39', '#8a8a5c', '#9a7f4a'
].map((hex) => new Color(hex));

interface Tip {
  position: Vector3;
  direction: Vector3;
  depth: number;
}

interface Segment {
  start: Vector3;
  end: Vector3;
  rStart: number;
  rEnd: number;
  radial: number;
}

export class HollowTree {
  readonly group = new Group();
  readonly leaves: InstancedMesh;
  readonly leafCards: InstancedMesh;
  readonly leafMaterial: MeshStandardMaterial;
  readonly cardMaterial: MeshStandardMaterial;
  readonly lanternMaterial: MeshStandardMaterial;
  readonly openingMaterial: ReturnType<typeof createOpeningMaterial>;
  readonly lanternGlowMaterial = createLanternGlowMaterial();
  readonly hollowLight = new PointLight('#ff9a45', 0, 26, 2);
  readonly crownLight = new PointLight('#ffab5c', 0, 30, 2);
  readonly interactionCenter = new Vector3(-7.6, 8.2, 4.8);
  readonly interactionRadius = 8.8;
  readonly openingCenter: Vector3;
  readonly lanternPositions: Vector3[] = [];

  private readonly sway = { value: 0 };
  private leafShader: { uniforms: Record<string, { value: number }> } | null = null;
  private readonly glowGeometry: BufferGeometry;

  constructor() {
    const rng = mulberry32(0x5e1ec7);
    const segments: Segment[] = [];
    const tips: Tip[] = [];

    const addSegment = (
      start: Vector3,
      end: Vector3,
      rStart: number,
      rEnd: number,
      radial: number
    ): void => {
      if (start.distanceToSquared(end) < 0.0001) return;
      segments.push({ start: start.clone(), end: end.clone(), rStart, rEnd, radial });
    };

    const grow = (
      start: Vector3,
      direction: Vector3,
      length: number,
      radius: number,
      depth: number
    ): void => {
      const pieces = depth === 0 ? 6 : depth === 1 ? 4 : 2;
      let position = start.clone();
      let dir = direction.clone().normalize();
      const baseRadius = radius;

      for (let i = 0; i < pieces; i++) {
        const bend = new Vector3(
          (rng() - 0.5) * 0.22,
          (rng() - 0.5) * 0.08 + (depth === 0 ? 0.015 : 0),
          (rng() - 0.5) * 0.22
        );
        dir = dir.clone().add(bend).normalize();
        const segLen = length / pieces;
        const end = position.clone().addScaledVector(dir, segLen);
        const t0 = i / pieces;
        const t1 = (i + 1) / pieces;
        addSegment(
          position,
          end,
          baseRadius * (1 - t0 * 0.44),
          baseRadius * (1 - t1 * 0.44),
          depth === 0 ? 9 : depth === 1 ? 7 : 5
        );
        position = end;
      }

      if (depth >= 2) {
        tips.push({ position: position.clone(), direction: dir.clone(), depth });
      }
      if (depth >= 4) return;

      const childCount = depth === 0 ? 4 : depth === 1 ? 3 : rng() > 0.42 ? 3 : 2;
      for (let c = 0; c < childCount; c++) {
        const isLeader = depth === 0 && c === 0;
        const az = (c / childCount) * Math.PI * 2 + rng() * 0.9 + (depth === 0 ? 0.3 : 0);
        const spread = isLeader ? 0.16 : 0.62 + rng() * 0.35;
        const up = isLeader ? 1.25 : 0.78 + rng() * 0.3;
        const lateral = new Vector3(Math.cos(az) * spread, up, Math.sin(az) * spread);
        const childDir = dir.clone().multiplyScalar(0.55).add(lateral).normalize();
        const childLength = length * (depth === 0 ? 0.78 : 0.7) * (0.86 + rng() * 0.28);
        const childRadius = radius * (depth === 0 ? 0.4 : 0.58) * (0.9 + rng() * 0.14);
        grow(position, childDir, childLength, childRadius, depth + 1);
      }
    };

    // The trunk leans a little into the valley, then splits into four great limbs.
    grow(new Vector3(0, -0.2, 0), new Vector3(0.055, 1, 0.035), 5.9, 1.62, 0);

    // Buttress roots, each a few tapering segments, splayed around the base.
    for (let i = 0; i < 7; i++) {
      const az = (i / 7) * Math.PI * 2 + rng() * 0.55;
      let p = new Vector3(Math.cos(az) * 0.72, 1.05 + rng() * 0.7, Math.sin(az) * 0.72);
      let dir = new Vector3(Math.cos(az), -0.28 - rng() * 0.12, Math.sin(az)).normalize();
      let r = 0.52 + rng() * 0.12;
      for (let k = 0; k < 3; k++) {
        const len = 1.5 + rng() * 0.8;
        const next = p.clone().addScaledVector(dir, len);
        addSegment(p, next, r, r * 0.58, 6);
        p = next;
        r *= 0.55;
        dir = dir.clone().add(new Vector3((rng() - 0.5) * 0.22, -0.08, (rng() - 0.5) * 0.22)).normalize();
      }
    }

    const merged = this.mergeSegments(segments);
    if (!merged) throw new Error('Hollow Tree geometry failed to merge');

    this.colorBark(merged);
    const barkMaterial = this.createBarkMaterial();
    const treeMesh = new Mesh(merged, barkMaterial);
    treeMesh.castShadow = true;
    treeMesh.receiveShadow = true;
    treeMesh.name = 'hollow-tree-branches';
    this.group.add(treeMesh);

    // —— leaf clusters —————————————————————————————————————————————
    const leafGeometry = new IcosahedronGeometry(1, 1);
    const leafMaterial = new MeshStandardMaterial({
      roughness: 0.92,
      metalness: 0,
      flatShading: true,
      vertexColors: false
    });
    leafMaterial.onBeforeCompile = (shader) => {
      this.leafShader = shader;
      shader.uniforms.uSwayTime = this.sway;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nuniform float uSwayTime;'
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float leafPhase = instanceMatrix[3].x * 0.47 + instanceMatrix[3].z * 0.39;
          float gust = sin(uSwayTime * 0.72 + leafPhase) * 0.5 + sin(uSwayTime * 1.71 + leafPhase * 2.3) * 0.22;
          transformed.x += gust * 0.13;
          transformed.z += gust * 0.08;
          transformed.y += sin(uSwayTime * 1.2 + leafPhase * 1.7) * 0.04;`
        );
    };
    leafMaterial.customProgramCacheKey = () => 'vesper-leaf-sway';

    const crownTips = tips.filter((t) => t.depth >= 2);
    const clusters: { position: Vector3; scale: number; rotation: number; color: Color }[] = [];

    for (const tip of crownTips) {
      const count = tip.depth >= 4 ? 4 : 3;
      for (let k = 0; k < count; k++) {
        const offset = new Vector3(
          (rng() - 0.5) * 2.0,
          (rng() - 0.25) * 1.4,
          (rng() - 0.5) * 2.0
        );
        clusters.push({
          position: tip.position.clone().add(offset),
          scale: 0.4 + rng() * 0.5,
          rotation: rng() * Math.PI,
          color: leafColors[Math.floor(rng() * leafColors.length)].clone()
        });
      }
    }

    // a layered inner mass: smaller clumps read as leaf texture, not one helmet
    for (let i = 0; i < 600; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 0.55) * 6.4;
      const y = 8.4 + rng() * 4.7 - Math.pow(r / 7.2, 2) * 1.9;
      clusters.push({
        position: new Vector3(Math.cos(a) * r, y, Math.sin(a) * r * 0.82),
        scale: 0.42 + rng() * 0.58,
        rotation: rng() * Math.PI,
        color: leafColors[Math.floor(rng() * leafColors.length)].clone()
      });
    }

    // crown-edge amber, a promise of evening
    for (let i = 0; i < 100; i++) {
      const a = rng() * Math.PI * 2;
      const r = 5.1 + rng() * 2.4;
      clusters.push({
        position: new Vector3(Math.cos(a) * r, 10.2 + rng() * 3.9, Math.sin(a) * r * 0.8),
        scale: 0.32 + rng() * 0.4,
        rotation: rng() * Math.PI,
        color: leafColors[6].clone().offsetHSL((rng() - 0.5) * 0.02, 0.02, (rng() - 0.5) * 0.05)
      });
    }

    const leaves = new InstancedMesh(leafGeometry, leafMaterial, clusters.length);
    const matrix = new Matrix4();
    const quat = new Quaternion();
    const euler = new Euler();
    const scale = new Vector3();
    const position = new Vector3();
    for (let i = 0; i < clusters.length; i++) {
      const cluster = clusters[i];
      euler.set(cluster.rotation * 0.4, cluster.rotation, cluster.rotation * 0.2);
      quat.setFromEuler(euler);
      position.copy(cluster.position);
      scale.set(cluster.scale * (0.9 + rng() * 0.25), cluster.scale * (0.72 + rng() * 0.25), cluster.scale);
      matrix.compose(position, quat, scale);
      leaves.setMatrixAt(i, matrix);
      leaves.setColorAt(i, cluster.color);
    }
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    leaves.castShadow = true;
    leaves.receiveShadow = true;
    leaves.frustumCulled = false;
    leaves.name = 'hollow-tree-canopy';
    this.leaves = leaves;
    this.leafMaterial = leafMaterial;
    this.group.add(leaves);

    // —— leaf fringe —————————————————————————————————————————————
    const cardGeometry = createLeafCardGeometry();
    const cardMaterial = new MeshStandardMaterial({
      roughness: 0.94,
      metalness: 0,
      flatShading: true,
      side: DoubleSide
    });
    cardMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uSwayTime = this.sway;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSwayTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float cardPhase = instanceMatrix[3].x * 0.51 + instanceMatrix[3].z * 0.33;
          float gust = sin(uSwayTime * 0.9 + cardPhase) * 0.5 + sin(uSwayTime * 2.1 + cardPhase * 2.2) * 0.26;
          transformed.x += gust * 0.055;
          transformed.z += gust * 0.04;
          transformed.y += sin(uSwayTime * 1.5 + cardPhase * 1.4) * 0.02;`
        );
    };
    cardMaterial.customProgramCacheKey = () => 'vesper-leaf-fringe';
    const CARD_COUNT = 2600;
    const cards = new InstancedMesh(cardGeometry, cardMaterial, CARD_COUNT);
    cards.frustumCulled = false;
    cards.castShadow = false;
    cards.receiveShadow = false;
    cards.name = 'hollow-tree-leaf-fringe';
    let cardIndex = 0;
    let cardGuard = 0;
    while (cardIndex < CARD_COUNT && cardGuard++ < CARD_COUNT * 8) {
      const cluster = clusters[Math.floor(rng() * clusters.length)];
      if (!cluster) continue;
      if (Math.hypot(cluster.position.x, cluster.position.z) < 2.7 || cluster.position.y < 6.2) continue;
      const dir = new Vector3(rng() - 0.5, rng() - 0.32, rng() - 0.5).normalize();
      position.copy(cluster.position).addScaledVector(dir, cluster.scale * (0.75 + rng() * 0.5));
      euler.set(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI);
      quat.setFromEuler(euler);
      const cardScale = 0.24 + rng() * 0.32;
      scale.set(cardScale, cardScale * (0.8 + rng() * 0.3), cardScale);
      matrix.compose(position, quat, scale);
      cards.setMatrixAt(cardIndex, matrix);
      const color = leafColors[Math.floor(rng() * leafColors.length)].clone();
      color.offsetHSL((rng() - 0.5) * 0.03, (rng() - 0.5) * 0.12, (rng() - 0.5) * 0.14);
      cards.setColorAt(cardIndex, color);
      cardIndex++;
    }
    cards.count = cardIndex;
    cards.instanceMatrix.needsUpdate = true;
    if (cards.instanceColor) cards.instanceColor.needsUpdate = true;
    this.leafCards = cards;
    this.cardMaterial = cardMaterial;
    this.group.add(cards);

    // —— hollow —————————————————————————————————————————————————————
    const openingDir = new Vector3(0.352, 0, 0.936).normalize();
    const openingCenter = new Vector3(0, 3.05, 0).addScaledVector(openingDir, 1.52);
    this.openingCenter = openingCenter.clone();
    const yaw = Math.atan2(openingDir.x, openingDir.z);

    const openingMaterial = createOpeningMaterial();
    this.openingMaterial = openingMaterial;
    const opening = new Mesh(new PlaneGeometry(2.8, 3.8), openingMaterial);
    opening.position.copy(openingCenter).addScaledVector(openingDir, 0.06);
    opening.rotation.y = yaw;
    opening.renderOrder = 3;
    this.group.add(opening);

    const rimGeometry = new TorusGeometry(1.16, 0.17, 7, 26);
    const rim = new Mesh(
      rimGeometry,
      new MeshStandardMaterial({ color: '#3a2c20', roughness: 0.92, metalness: 0 })
    );
    rim.position.copy(openingCenter).addScaledVector(openingDir, 0.09);
    rim.rotation.y = yaw;
    rim.scale.set(1.04, 1.28, 1);
    rim.castShadow = true;
    this.group.add(rim);

    this.hollowLight.position.copy(openingCenter).addScaledVector(openingDir, 0.9);
    this.hollowLight.position.y += 0.25;
    this.group.add(this.hollowLight);

    // —— lanterns ——————————————————————————————————————————————————
    const chosen: Tip[] = [];
    const shuffled = crownTips.slice().sort(() => rng() - 0.5);
    for (const tip of shuffled) {
      if (tip.position.y < 5.8 || tip.position.y > 11.8) continue;
      if (Math.hypot(tip.position.x, tip.position.z) < 4.0) continue;
      let tooClose = false;
      for (const other of chosen) {
        if (tip.position.distanceTo(other.position) < 2.2) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
      chosen.push(tip);
      if (chosen.length >= 7) break;
    }

    const lanternPositions: Vector3[] = [];
    const linePositions: number[] = [];
    const glowPositions: number[] = [];
    const glowPhases: number[] = [];
    const glowSizes: number[] = [];
    for (let i = 0; i < chosen.length; i++) {
      const anchor = chosen[i].position;
      const outward = new Vector3(anchor.x, 0, anchor.z).normalize();
      const drop = 1.3 + rng() * 0.8;
      const body = anchor.clone().addScaledVector(outward, 1.3);
      body.y -= drop;
      body.y = Math.max(4.4, body.y);
      lanternPositions.push(body);
      linePositions.push(anchor.x, anchor.y, anchor.z, body.x, body.y + 0.12, body.z);
      glowPositions.push(body.x, body.y, body.z);
      glowPhases.push(rng());
      glowSizes.push(10.0 + rng() * 5.0);
    }

    // A handful of long-hanging lanterns clear of the canopy, so the ritual
    // of the tree lighting itself is legible from the hero view.
    const staged = [
      { body: new Vector3(-5.1, 5.5, 2.6), anchor: new Vector3(-5.9, 8.3, 3.0) },
      { body: new Vector3(4.0, 5.0, 2.2), anchor: new Vector3(4.9, 8.5, 2.5) },
      { body: new Vector3(-1.5, 4.7, 4.2), anchor: new Vector3(-1.9, 8.2, 5.0) },
      { body: new Vector3(2.3, 6.1, -2.5), anchor: new Vector3(3.2, 9.0, -2.9) },
      { body: new Vector3(-4.5, 6.7, -1.5), anchor: new Vector3(-5.3, 9.5, -1.9) }
    ];
    for (let i = 0; i < staged.length; i++) {
      const s = staged[i];
      lanternPositions.push(s.body);
      linePositions.push(s.anchor.x, s.anchor.y, s.anchor.z, s.body.x, s.body.y + 0.12, s.body.z);
      glowPositions.push(s.body.x, s.body.y, s.body.z);
      glowPhases.push(rng());
      glowSizes.push(11.0 + rng() * 4.0);
    }

    const lanternGeometry = new OctahedronGeometry(0.19, 0);
    const lanternMaterial = new MeshStandardMaterial({
      color: '#2b1a0c',
      emissive: new Color('#ff9f4a'),
      emissiveIntensity: 0,
      roughness: 0.5,
      metalness: 0.15
    });
    this.lanternMaterial = lanternMaterial;
    const lanterns = new InstancedMesh(lanternGeometry, lanternMaterial, lanternPositions.length);
    const lm = new Matrix4();
    const lq = new Quaternion();
    const ls = new Vector3(1.1, 1.65, 1.1);
    for (let i = 0; i < lanternPositions.length; i++) {
      matrix.compose(lanternPositions[i], lq, ls);
      lm.copy(matrix);
      lanterns.setMatrixAt(i, lm);
    }
    lanterns.instanceMatrix.needsUpdate = true;
    lanterns.name = 'lanterns';
    this.group.add(lanterns);
    this.lanternPositions.push(...lanternPositions);

    const lineGeometry = new BufferGeometry();
    lineGeometry.setAttribute('position', new BufferAttribute(new Float32Array(linePositions), 3));
    const lines = new LineSegments(
      lineGeometry,
      new LineBasicMaterial({ color: '#241a12', transparent: true, opacity: 0.72 })
    );
    lines.name = 'lantern-strings';
    this.group.add(lines);

    const glowGeometry = new BufferGeometry();
    glowGeometry.setAttribute('position', new BufferAttribute(new Float32Array(glowPositions), 3));
    glowGeometry.setAttribute('aPhase', new BufferAttribute(new Float32Array(glowPhases), 1));
    glowGeometry.setAttribute('aSize', new BufferAttribute(new Float32Array(glowSizes), 1));
    this.glowGeometry = glowGeometry;
    const glow = new Points(glowGeometry, this.lanternGlowMaterial);
    glow.name = 'lantern-glow';
    glow.frustumCulled = false;
    this.group.add(glow);

    this.crownLight.position.set(-0.8, 9.2, 0.2);
    this.crownLight.castShadow = false;
    this.group.add(this.crownLight);

    this.group.scale.setScalar(0.84);
    this.group.position.set(
      TREE_POSITION.x,
      terrainHeight(TREE_POSITION.x, TREE_POSITION.z) + 0.02,
      TREE_POSITION.z
    );
  }

  private mergeSegments(segments: Segment[]): BufferGeometry | null {
    const geometries: BufferGeometry[] = [];
    const quat = new Quaternion();
    const dir = new Vector3();
    for (const segment of segments) {
      const length = segment.start.distanceTo(segment.end);
      if (length < 0.02) continue;
      const geometry = new CylinderGeometry(
        segment.rEnd,
        segment.rStart,
        length,
        segment.radial,
        1,
        true
      );
      geometry.translate(0, length / 2, 0);
      dir.copy(segment.end).sub(segment.start).normalize();
      quat.setFromUnitVectors(UP, dir);
      geometry.applyQuaternion(quat);
      geometry.translate(segment.start.x, segment.start.y, segment.start.z);
      geometries.push(geometry);
    }
    const merged = mergeGeometries(geometries, false);
    for (const geometry of geometries) geometry.dispose();
    return merged;
  }

  private colorBark(geometry: BufferGeometry): void {
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const colors = new Float32Array(position.count * 3);
    const c = new Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      const n = fbm2(x * 1.65 + z * 1.2, y * 2.1 + 4.0, 4);
      const shade = smoothstep(0.22, 0.78, n);
      c.copy(barkDark).lerp(barkMid, shade).lerp(barkLight, smoothstep(0.62, 0.94, n) * 0.55);

      const upness = Math.abs(normal.getY(i));
      const mossN = noise2(x * 2.2 + 5.0, z * 2.2 - 3.0);
      const mossMask = smoothstep(0.25, 0.9, upness) * smoothstep(0.42, 0.8, mossN) * 0.6;
      c.lerp(moss, mossMask);

      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
  }

  private createBarkMaterial(): MeshStandardMaterial {
    const material = new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vBarkPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBarkPos = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vBarkPos;
          float barkHash(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }
          float barkNoise(vec2 p) {
            vec2 i = floor(p); vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(mix(barkHash(i), barkHash(i + vec2(1.0, 0.0)), u.x),
                       mix(barkHash(i + vec2(0.0, 1.0)), barkHash(i + vec2(1.0, 1.0)), u.x), u.y);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float barkGrain = barkNoise(vBarkPos.xz * 7.0 + vec2(vBarkPos.y * 2.7, 0.0));
          barkGrain += barkNoise(vBarkPos.xy * 19.0) * 0.35;
          diffuseColor.rgb *= 0.82 + 0.32 * barkGrain;`
        );
    };
    material.customProgramCacheKey = () => 'vesper-bark-grain';
    return material;
  }

  update(time: number, lantern: number, flare: number, night: number): void {
    this.sway.value = time;
    if (this.leafShader) this.leafShader.uniforms.uSwayTime.value = time;
    COLOR_TMP.copy(WHITE).lerp(COOL_LEAF, night * 0.55);
    this.leafMaterial.color.copy(COLOR_TMP);
    this.cardMaterial.color.copy(COLOR_TMP);
    this.leafMaterial.emissive.setRGB(0.008 * night, 0.022 * night, 0.02 * night);
    this.cardMaterial.emissive.setRGB(0.006 * night, 0.018 * night, 0.016 * night);
    const strength = lantern * (1 + flare * 1.8);
    this.lanternMaterial.emissiveIntensity = strength * 3.4;
    this.lanternGlowMaterial.uniforms.uTime.value = time;
    this.lanternGlowMaterial.uniforms.uOpacity.value = lantern * (0.75 + flare * 0.9);
    this.openingMaterial.uniforms.uTime.value = time;
    this.openingMaterial.uniforms.uGlow.value = lantern * (0.9 + flare * 1.2);
    this.hollowLight.intensity = lantern * (12 + flare * 22);
    this.crownLight.intensity = lantern * (8 + flare * 12);
    this.glowGeometry.setDrawRange(0, Math.round(this.lanternPositions.length * Math.max(0.15, lantern)));
  }
}

function createLeafCardGeometry(): BufferGeometry {
  const geometry = new BufferGeometry();
  const positions = new Float32Array([
    0, 0, 0,
    -0.38, 0.2, 0.02,
    0, 0.74, 0.08,
    0.38, 0.2, 0.02
  ]);
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.computeVertexNormals();
  return geometry;
}

const WHITE = new Color('#ffffff');
const COOL_LEAF = new Color('#9db7ae');
const COLOR_TMP = new Color();
