import { ACESFilmicToneMapping, Fog, PCFShadowMap, PerspectiveCamera, Raycaster, Scene, SRGBColorSpace, Vector2, Vector3, WebGLRenderer } from 'three';
import { Atmosphere } from '../core/palette';
import { createSolar, solarAt } from '../core/solar';
import { clamp, easeInOutCubic, lerp, wrapHours } from '../core/math';
import { windTime } from '../shaders/wind';
import { createSky } from './sky';
import { createLighting } from './lighting';
import { createMountains } from './mountains';
import { createTerrain } from './terrain';
import { createRiver } from './river';
import { createVegetation } from './vegetation';
import { createTree } from './tree';
import { createBirds } from './birds';
import { createNight } from './night';
import { createCameraRig, type CameraRig, HERO_EYE, HERO_TARGET } from './camera-rig';
import { createPost, type Post } from './post';
import { QualityController, type QualityMode } from './quality';

export const DAY_HOUR = 12.5;
export const NIGHT_HOUR = 0.0;
export const DEFAULT_HOUR = 17.67;
const AUTO_RATE = 24 / 360; // one full day in six minutes
const TOGGLE_SECONDS = 3.2;
const CLICK_COOLDOWN = 2.5;

export type TimeMode = 'day' | 'night' | 'auto' | 'manual';

export interface WorldState {
  time: number;
  mode: TimeMode;
  quality: QualityMode;
  effectiveQuality: string;
  fps: number;
  drawCalls: number;
  triangles: number;
  ready: boolean;
  autoCycle: boolean;
  nightAmount: number;
  entered: boolean;
  introActive: boolean;
  contextLost: boolean;
  cpuJsMs: number;
  cpuRenderMs: number;
}

export interface World {
  readonly ready: Promise<void>;
  readonly state: WorldState;
  readonly rig: CameraRig;
  readonly canvas: HTMLCanvasElement;
  readonly treeAnchor: Vector3;
  onFrame(cb: (elapsed: number) => void): void;
  project(p: Vector3): { x: number; y: number; visible: boolean };
  enter(): void;
  jumpTo(hours: number, mode: TimeMode): void;
  scrubTo(hours: number): void;
  toggleTo(target: 'day' | 'night'): void;
  setAuto(on: boolean): void;
  setQuality(q: QualityMode): void;
  resetCamera(): void;
  hitTree(nx: number, ny: number): boolean;
  clickTree(): boolean;
  setRunning(on: boolean): void;
}

/** Keeps the canvas portrait-friendly: a slightly wider lens and a dolly back on narrow screens. */
function fovFor(aspect: number): number {
  return aspect >= 1.2 ? 46 : lerp(46, 50, clamp((1.2 - aspect) / 0.65, 0, 1));
}
function frameScaleFor(aspect: number): number {
  return clamp(1 + (1.2 - aspect) * 0.7, 1, 1.5);
}

export function createWorld(canvas: HTMLCanvasElement, reducedMotion: boolean, mobile: boolean): World {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'default' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  // The key light only moves with time, so shadows are re-rendered on demand, not every frame.
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;

  const scene = new Scene();
  scene.fog = new Fog(0xefe6cf, 90, 520);
  const camera = new PerspectiveCamera(46, 1, 0.5, 2400);

  const atmo = new Atmosphere();
  const solar = createSolar();
  solarAt(DEFAULT_HOUR, solar);
  atmo.update(solar);

  const sky = createSky();
  scene.add(sky.mesh);
  const tree = createTree(scene);
  const lighting = createLighting(scene, 2048, tree.lanterns);
  const mountains = createMountains(scene);
  const terrain = createTerrain(scene);
  const river = createRiver(scene);
  const vegetation = createVegetation(scene, 555);
  const birds = createBirds(scene);
  const night = createNight(scene, tree.lanterns, tree.hollow, tree.hitSphere.center);

  const raycaster = new Raycaster();
  const ndc = new Vector2();
  const rig = createCameraRig(camera, canvas, (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    return hitTreeAt(ndc.x, ndc.y);
  });
  rig.setMotion(reducedMotion ? 0.35 : 1);

  const post: Post = createPost(renderer, scene, camera);
  const quality = new QualityController();
  let appliedLevel = '';
  let pixelScale = 1;

  const state: WorldState = {
    time: DEFAULT_HOUR,
    mode: 'manual',
    quality: 'auto',
    effectiveQuality: 'high',
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    ready: false,
    autoCycle: false,
    nightAmount: 0,
    entered: false,
    introActive: false,
    contextLost: false,
    cpuJsMs: 0,
    cpuRenderMs: 0,
  };

  let time = DEFAULT_HOUR;
  let shadowTime = -99;
  let autoOn = false;
  let tween: { from: number; delta: number; t0: number; to: number } | null = null;
  let elapsed = 0;
  let burstAt = -100;
  let lastClick = -100;
  let running = true;
  let rafId = 0;
  let last = performance.now();
  let readyResolve: () => void = () => undefined;
  const ready = new Promise<void>((res) => {
    readyResolve = res;
  });
  const frameHooks: Array<(e: number) => void> = [];

  const hitTreeAt = (nx: number, ny: number): boolean => {
    raycaster.setFromCamera(new Vector2(nx, ny), camera);
    return raycaster.ray.intersectsSphere(tree.hitSphere);
  };

  const fitFrame = (): void => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const aspect = w / h;
    const cap = Math.min(quality.profile.dprCap, mobile ? 1.5 : 2);
    const dpr = Math.min(window.devicePixelRatio || 1, cap);
    post.setSize(w, h, dpr);
    camera.aspect = aspect;
    camera.fov = fovFor(aspect);
    camera.updateProjectionMatrix();
    rig.setFrameScale(frameScaleFor(aspect));
    rig.setPortrait(clamp((1 - aspect) / 0.45, 0, 1));
    if (!state.entered) rig.reset(false);
    pixelScale = dpr * (h / 900);
  };

  const applyQuality = (): void => {
    const level = quality.level;
    if (level === appliedLevel) return;
    appliedLevel = level;
    lighting.setShadowSize(quality.profile.shadow);
    renderer.shadowMap.needsUpdate = true;
    post.setBloomBase(quality.profile.bloom);
    fitFrame();
  };

  fitFrame();
  applyQuality();

  const onResize = (): void => fitFrame();
  window.addEventListener('resize', onResize);
  const onLost = (e: Event): void => {
    e.preventDefault();
    running = false;
    state.contextLost = true;
  };
  const onRestored = (): void => {
    state.contextLost = false;
    last = performance.now();
    running = true;
    fitFrame();
  };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const frame = (now: number): void => {
    rafId = requestAnimationFrame(frame);
    if (!running) {
      last = now;
      return;
    }
    const rawDt = Math.max((now - last) / 1000, 0.001);
    const dt = clamp(rawDt, 0.001, 0.2); // time-lapse and day cycle follow wall time at low fps; the fps readout uses raw dt
    last = now;
    elapsed += dt;
    state.fps = lerp(state.fps, 1 / rawDt, 0.05);
    const tFrame = performance.now();

    if (tween) {
      const p = clamp((elapsed - tween.t0) / TOGGLE_SECONDS, 0, 1);
      time = p >= 1 ? tween.to : wrapHours(tween.from + tween.delta * easeInOutCubic(p));
      if (p >= 1) tween = null;
    } else if (autoOn) {
      time = wrapHours(time + dt * AUTO_RATE);
    }
    state.time = time;
    if (Math.abs(time - shadowTime) > 0.002) {
      shadowTime = time;
      renderer.shadowMap.needsUpdate = true;
    }

    solarAt(time, solar);
    atmo.update(solar);
    state.nightAmount = atmo.nightAmount;
    state.autoCycle = autoOn;

    const sinceBurst = elapsed - burstAt;
    const flare = burstAt < 0 ? 0 : Math.exp(-Math.max(0, sinceBurst) * 0.9);
    const flyBurst = burstAt < 0 ? 0 : (1 - Math.exp(-Math.max(0, sinceBurst) * 2.5)) * Math.exp(-Math.max(0, sinceBurst) * 0.55);
    const birdBurst = burstAt < 0 ? 0 : Math.min(1, Math.max(0, sinceBurst) * 1.5) * Math.exp(-Math.max(0, sinceBurst - 1.2) * 0.45);

    windTime.value = elapsed * (reducedMotion ? 0.5 : 1);
    const fog = scene.fog as Fog;
    fog.color.copy(atmo.c.haze);
    sky.update(atmo, solar, elapsed, camera.position);
    lighting.update(solar, atmo, tree.hitSphere.center, atmo.lanternAmount);
    mountains.update(atmo, solar);
    terrain.update(atmo, elapsed);
    river.update(atmo, solar, elapsed, camera.position, reducedMotion ? 0.4 : 1);
    vegetation.update(atmo, elapsed, quality.profile.density);
    tree.update(atmo, elapsed, flare);
    birds.update(atmo, solar, elapsed, birdBurst);
    night.update(atmo, elapsed, flyBurst, flare, pixelScale, quality.profile.density);
    rig.update(dt, elapsed);
    if (quality.observe(dt)) applyQuality();
    state.effectiveQuality = quality.level;
    state.introActive = rig.introActive;

    const tRender0 = performance.now();
    renderer.info.reset();
    post.render(elapsed, atmo.nightAmount);
    const tRender1 = performance.now();
    state.cpuJsMs = lerp(state.cpuJsMs, tRender0 - tFrame, 0.1);
    state.cpuRenderMs = lerp(state.cpuRenderMs, tRender1 - tRender0, 0.1);
    state.drawCalls = renderer.info.render.calls;
    state.triangles = renderer.info.render.triangles;

    if (!state.ready && elapsed > 0.2) {
      state.ready = true;
      readyResolve();
    }
    for (const cb of frameHooks) cb(elapsed);
  };
  rafId = requestAnimationFrame(frame);

  // Debug-only handle for QA (open with ?debug). Not part of the public API.
  if (new URLSearchParams(window.location.search).has('debug')) {
    Object.assign(window, { __VESPERVALE_DEBUG__: { renderer, scene, camera, post, rig, heroEye: HERO_EYE, heroTarget: HERO_TARGET } });
  }

  return {
    ready,
    state,
    rig,
    canvas,
    treeAnchor: tree.anchor,
    onFrame(cb) {
      frameHooks.push(cb);
    },
    project(p) {
      const v = p.clone().project(camera);
      const r = canvas.getBoundingClientRect();
      return {
        x: r.left + ((v.x + 1) / 2) * r.width,
        y: r.top + ((1 - v.y) / 2) * r.height,
        visible: v.z < 1 && Math.abs(v.x) < 1.2 && Math.abs(v.y) < 1.2,
      };
    },
    enter() {
      if (state.entered) return;
      state.entered = true;
      rig.startIntro(reducedMotion);
    },
    jumpTo(hours, mode) {
      tween = null;
      autoOn = false;
      time = wrapHours(hours);
      state.mode = mode;
    },
    scrubTo(hours) {
      tween = null;
      autoOn = false;
      time = wrapHours(hours);
      state.mode = 'manual';
    },
    toggleTo(target) {
      const goal = target === 'day' ? DAY_HOUR : NIGHT_HOUR;
      const delta = wrapHours(goal - time);
      autoOn = false;
      state.mode = target;
      if (delta < 0.01) {
        time = goal;
        return;
      }
      tween = { from: time, delta, t0: elapsed, to: goal };
    },
    setAuto(on) {
      autoOn = on;
      if (on) {
        tween = null;
        state.mode = 'auto';
      } else if (state.mode === 'auto') {
        state.mode = 'manual';
      }
    },
    setQuality(q) {
      quality.setMode(q);
      state.quality = q;
      applyQuality();
    },
    resetCamera() {
      rig.reset(true);
    },
    hitTree(nx, ny) {
      return hitTreeAt(nx, ny);
    },
    clickTree() {
      if (elapsed - lastClick < CLICK_COOLDOWN) return false;
      lastClick = elapsed;
      burstAt = elapsed;
      return true;
    },
    setRunning(on) {
      running = on;
      last = performance.now();
      if (!on) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (rafId === 0) {
        rafId = requestAnimationFrame(frame);
      }
    },
  };
}
