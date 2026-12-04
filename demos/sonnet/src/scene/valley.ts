import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  HemisphereLight,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { AtmosphereUniforms, createAtmosphere, syncAtmosphere } from './atmosphere';
import { Birds } from './birds';
import { EnvState } from './environment';
import { FIREFLY_MAX, Fireflies } from './fireflies';
import { createMountains } from './mountains';
import { Post } from './post';
import { createRiver, RiverHandle } from './river';
import { CameraRig } from './rig';
import { Sky } from './sky';
import { createTerrain, TerrainHandle } from './terrain';
import { createTree, TreeHandle } from './tree';
import { clamp, lerp, smootherstep } from './util';

export type QualitySetting = 'auto' | 'high' | 'low';
export type ModeName = 'day' | 'night' | 'auto';

export const DEFAULT_HOUR = 17.67;
const DAY_TARGET = 12.6;
const NIGHT_TARGET = 23.4;
const AUTO_HOURS_PER_SECOND = 24 / 360; // a full day in six minutes
const TOGGLE_SECONDS = 3.2;

interface Level {
  dpr: number;
  shadow: number;
  density: number;
  fireflies: number;
  bloom: boolean;
}
const LEVELS: Level[] = [
  { dpr: 1, shadow: 1024, density: 0.35, fireflies: 140, bloom: true },
  { dpr: 1.25, shadow: 1024, density: 0.65, fireflies: 200, bloom: true },
  { dpr: 2, shadow: 2048, density: 1, fireflies: FIREFLY_MAX, bloom: true },
];

export interface ValleyEvents {
  onTreeHover?: () => void;
  onFlare?: () => void;
}

export class Valley {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(42, 1.6, 0.5, 1600);
  readonly env = new EnvState();
  readonly atmo: AtmosphereUniforms = createAtmosphere();
  readonly rig: CameraRig;
  private readonly post: Post;
  private readonly sky: Sky;
  private readonly terrain: TerrainHandle;
  private readonly tree: TreeHandle;
  private readonly river: RiverHandle;
  private readonly birds: Birds;
  private readonly fireflies: Fireflies;
  private readonly sun: DirectionalLight;
  private readonly fill: DirectionalLight;
  private readonly hemi: HemisphereLight;
  private readonly ray = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly tmpV = new Vector3();

  hour = DEFAULT_HOUR;
  autoCycle = false;
  private tween: { from: number; to: number; t: number; dur: number } | null = null;
  private time = 0;
  private last = 0;
  private running = false;
  private raf = 0;
  private frames = 0;
  private fpsAvg = 60;
  private frameMs = 16;
  private flare = 0;
  private flareCool = 0;
  private lostContext = false;
  private reduced = false;
  qualitySetting: QualitySetting = 'auto';
  private level = 2;
  private lastLevelChange = 0;
  private slowAcc = 0;
  private drawCalls = 0;
  private triangles = 0;
  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private readonly isMobile: boolean;
  readonly events: ValleyEvents = {};
  private firstFrameDone = false;
  private cleanup: (() => void)[] = [];
  onFirstFrame: (() => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.isMobile = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    const r = this.renderer;
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = ACESFilmicToneMapping;
    r.shadowMap.enabled = true;
    // three r18x folded PCFSoftShadowMap into PCFShadowMap (soft by default)
    r.shadowMap.type = PCFShadowMap;
    r.info.autoReset = false;
    r.setClearColor(new Color(0x0a1220), 1);

    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.pixelRatio = this.targetPixelRatio();
    r.setPixelRatio(this.pixelRatio);
    this.width = canvas.clientWidth || innerWidth;
    this.height = canvas.clientHeight || innerHeight;
    r.setSize(this.width, this.height, false);

    // ---- lights
    this.hemi = new HemisphereLight(0xffffff, 0x444444, 1);
    this.sun = new DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -48;
    sc.right = 48;
    sc.top = 40;
    sc.bottom = -34;
    sc.near = 10;
    sc.far = 260;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.06;
    this.sun.target.position.set(-5, 1, 4);
    this.fill = new DirectionalLight(0xffffff, 0.3);
    this.fill.position.set(-14, 18, 70);
    this.fill.target.position.set(-4, 4, 0);
    this.scene.add(this.hemi, this.sun, this.sun.target, this.fill, this.fill.target);

    // ---- world
    this.sky = new Sky(this.atmo, this.pixelRatio);
    this.scene.add(this.sky.dome, this.sky.stars);
    createMountains(this.atmo).forEach((m) => this.scene.add(m));
    this.terrain = createTerrain(this.atmo);
    this.scene.add(this.terrain.group);
    this.river = createRiver(this.atmo);
    this.scene.add(this.river.mesh);
    this.tree = createTree(this.atmo);
    this.scene.add(this.tree.group);
    this.river.setLanterns(this.tree.lanternWorld);
    this.birds = new Birds(this.atmo);
    this.scene.add(this.birds.mesh);
    this.fireflies = new Fireflies(this.atmo, this.pixelRatio);
    this.scene.add(this.fireflies.points);

    this.rig = new CameraRig(this.camera, canvas);
    this.rig.setReducedMotion(this.reduced);
    this.rig.setAspect(this.width / this.height);
    this.rig.holdPreIntro();
    this.rig.onTap = (x, y) => this.handleTap(x, y);
    this.rig.onDoubleTap = (x, y) => {
      if (!this.hitTree(x, y)) this.rig.resetCamera(true);
    };
    this.rig.onHover = (x, y) => this.handleHover(x, y);

    this.post = new Post(r, this.scene, this.camera, this.width, this.height, this.pixelRatio);
    this.post.setSize(this.width, this.height, this.pixelRatio);

    this.env.set(this.hour);
    this.applyLevel();

    // ---- lifecycle
    const onResize = (): void => this.resize();
    addEventListener('resize', onResize);
    this.cleanup.push(() => removeEventListener('resize', onResize));
    const onVis = (): void => {
      this.last = 0;
    };
    document.addEventListener('visibilitychange', onVis);
    this.cleanup.push(() => document.removeEventListener('visibilitychange', onVis));
    const onLost = (e: Event): void => {
      e.preventDefault();
      this.lostContext = true;
      cancelAnimationFrame(this.raf);
    };
    const onRestored = (): void => {
      this.lostContext = false;
      this.resize();
      this.last = 0;
      if (this.running) this.raf = requestAnimationFrame(this.frame);
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    this.cleanup.push(() => {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    });
  }

  private targetPixelRatio(): number {
    const cap = this.isMobile ? 1.5 : 2;
    const lvl = LEVELS[this.level] ?? LEVELS[2];
    return Math.min(devicePixelRatio || 1, cap, Math.max(lvl?.dpr ?? 2, 1));
  }

  // ------------------------------------------------------------------ quality
  setQuality(q: QualitySetting): void {
    this.qualitySetting = q;
    if (q === 'high') this.level = 2;
    else if (q === 'low') this.level = 0;
    else this.level = this.isMobile ? 1 : 2;
    this.slowAcc = 0;
    this.lastLevelChange = this.time;
    this.applyLevel();
  }

  private applyLevel(): void {
    const lvl = LEVELS[this.level];
    this.pixelRatio = this.targetPixelRatio();
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.post.setSize(this.width, this.height, this.pixelRatio);
    this.post.setBloom(lvl.bloom);
    this.sky.setPixelRatio(this.pixelRatio);
    this.fireflies.setPixelRatio(this.pixelRatio);
    this.fireflies.setCount(lvl.fireflies);
    this.terrain.setDensity(this.isMobile ? lvl.density * 0.8 : lvl.density);
    if (this.sun.shadow.mapSize.x !== lvl.shadow) {
      this.sun.shadow.mapSize.set(lvl.shadow, lvl.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  private resize(): void {
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    if (w === this.width && h === this.height && !this.lostContext) return;
    this.width = w;
    this.height = h;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.post.setSize(w, h, this.pixelRatio);
    this.rig.setAspect(w / h);
  }

  // ------------------------------------------------------------------ time
  setTime(h: number): void {
    this.tween = null;
    this.hour = ((h % 24) + 24) % 24;
    this.autoCycle = false;
    this.env.set(this.hour);
  }

  /** Scrubbing from the UI: continuous, no mode change beyond pausing the auto cycle. */
  scrub(h: number): void {
    this.setTime(h);
  }

  setMode(mode: ModeName): void {
    if (mode === 'auto') {
      this.autoCycle = true;
      this.tween = null;
      return;
    }
    this.autoCycle = false;
    this.glideTo(mode === 'day' ? DAY_TARGET : NIGHT_TARGET);
  }

  toggleDayNight(): void {
    this.setMode(this.env.sunDir.y > 0 ? 'night' : 'day');
  }

  setAutoCycle(on: boolean): void {
    this.autoCycle = on;
    if (on) this.tween = null;
  }

  private glideTo(target: number): void {
    // always travel forward in time so the sun sets (or rises) on the way
    let to = target;
    while (to <= this.hour + 0.5) to += 24;
    this.tween = { from: this.hour, to, t: 0, dur: TOGGLE_SECONDS };
  }

  get mode(): string {
    return this.autoCycle ? 'auto' : this.env.sunDir.y > 0 ? 'day' : 'night';
  }

  // ------------------------------------------------------------------ interaction
  private pick(x: number, y: number): boolean {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(((x - rect.left) / rect.width) * 2 - 1, -(((y - rect.top) / rect.height) * 2 - 1));
    this.ray.setFromCamera(this.ndc, this.camera);
    return this.ray.intersectObjects(this.tree.hitMeshes, false).length > 0;
  }
  private hitTree(x: number, y: number): boolean {
    return this.pick(x, y);
  }
  private handleTap(x: number, y: number): void {
    if (this.pick(x, y)) this.awakenTree();
  }
  private hoverAt = 0;
  private hovering = false;
  private handleHover(x: number, y: number): void {
    const now = performance.now();
    if (now - this.hoverAt < 70) return;
    this.hoverAt = now;
    const hit = this.pick(x, y);
    if (hit !== this.hovering) {
      this.hovering = hit;
      this.canvas.style.cursor = hit ? 'pointer' : '';
      if (hit) this.events.onTreeHover?.();
    }
  }

  /** Firefly burst, birds flush from the canopy, lanterns flare. Cooldown-protected. */
  awakenTree(): boolean {
    if (this.time < this.flareCool) return false;
    this.flareCool = this.time + 3.0;
    this.flare = 1;
    this.fireflies.burst(this.tree.hollowWorld);
    const o = this.tmpV.copy(this.tree.hollowWorld);
    o.y += 6;
    this.birds.startle(o);
    this.events.onFlare?.();
    return true;
  }

  // ------------------------------------------------------------------ loop
  start(): Promise<void> {
    this.running = true;
    this.raf = requestAnimationFrame(this.frame);
    return new Promise((res) => {
      this.onFirstFrame = res;
    });
  }

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    if (this.lostContext) return;
    const t = now / 1000;
    if (this.last === 0) this.last = t;
    const dt = clamp(t - this.last, 0, 0.1);
    this.last = t;
    this.update(dt);
    this.renderer.info.reset();
    this.post.render(dt);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
    if (!this.firstFrameDone) {
      this.firstFrameDone = true;
      this.onFirstFrame?.();
    }
  };

  private update(dt: number): void {
    this.time += dt;
    this.frames++;
    if (dt > 0) {
      this.frameMs = lerp(this.frameMs, dt * 1000, 0.05);
      this.fpsAvg = 1000 / this.frameMs;
    }
    // time of day
    if (this.tween) {
      this.tween.t += dt;
      const k = smootherstep(this.tween.t / this.tween.dur);
      this.hour = (lerp(this.tween.from, this.tween.to, k) + 24) % 24;
      if (this.tween.t >= this.tween.dur) this.tween = null;
    } else if (this.autoCycle) {
      this.hour = (this.hour + dt * AUTO_HOURS_PER_SECOND) % 24;
    }
    this.env.set(this.hour);
    const env = this.env;
    syncAtmosphere(this.atmo, env, this.time);

    this.flare = Math.max(0, this.flare - dt / 3.2);
    const flareEase = this.flare * this.flare;

    // lights
    this.hemi.color.copy(env.hemiSky);
    this.hemi.groundColor.copy(env.hemiGround);
    this.hemi.intensity = env.hemiInt * 2.4;
    this.sun.color.copy(env.lightColor);
    this.sun.intensity = env.lightIntensity;
    const dir = this.tmpV.copy(env.lightDir);
    dir.y = Math.max(dir.y, 0.1);
    dir.normalize();
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 110);
    this.fill.color.copy(env.fillColor);
    this.fill.intensity = env.fillInt * 1.7;

    this.rig.update(dt, this.time);
    this.sky.update(env, this.camera);
    this.tree.update(env, this.time, flareEase);
    this.river.update(env);
    this.birds.update(dt, this.time, env, this.reduced);
    this.fireflies.update(dt, env);
    this.atmo.uWind.value = this.reduced ? 0.45 : 1;
    this.renderer.toneMappingExposure = env.exposure;
    this.post.update(env, this.time);

    this.autoQuality(dt);
  }

  private autoQuality(dt: number): void {
    if (this.qualitySetting !== 'auto' || this.level === 0) return;
    if (this.time < 4) return; // ignore shader compile hitches
    if (this.time - this.lastLevelChange < 3) return;
    if (dt > 0.034) this.slowAcc += dt;
    else this.slowAcc = Math.max(0, this.slowAcc - dt * 0.5);
    if (this.slowAcc > 1.6) {
      this.level -= 1;
      this.slowAcc = 0;
      this.lastLevelChange = this.time;
      this.applyLevel();
    }
  }

  getState(): { time: number; mode: string; quality: string; fps: number; drawCalls: number; triangles: number; ready: boolean } {
    return {
      time: Math.round(this.hour * 100) / 100,
      mode: this.mode,
      quality: this.qualitySetting === 'auto' ? `auto(${['low', 'medium', 'high'][this.level]})` : this.qualitySetting,
      fps: Math.round(this.fpsAvg * 10) / 10,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      ready: this.firstFrameDone,
    };
  }

  dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.rig.dispose();
    this.scene.traverse((o) => {
      const m = o as unknown as { geometry?: { dispose(): void }; material?: { dispose(): void } | { dispose(): void }[] };
      m.geometry?.dispose();
      if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
      else m.material?.dispose();
    });
    this.renderer.dispose();
  }
}
