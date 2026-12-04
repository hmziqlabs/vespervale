import {
  ACESFilmicToneMapping,
  FogExp2,
  HalfFloatType,
  PCFShadowMap,
  Raycaster,
  Scene,
  Sphere,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';

import { CameraRig } from '../scene/camera';
import { buildSky, paintSky } from '../scene/sky';
import { buildMountains } from '../scene/mountains';
import { buildTerrain } from '../scene/terrain';
import { buildRiver } from '../scene/river';
import { HollowTree } from '../scene/tree';
import { buildVegetation } from '../scene/vegetation';
import { BirdFlock } from '../scene/birds';
import { FireflyBurst, Fireflies } from '../scene/fireflies';
import { buildAtmosphere, paintAtmosphere, updateAtmosphere } from '../scene/atmosphere';
import { Lighting } from '../scene/lighting';
import { createPalette, samplePalette, type Palette } from '../core/palette';
import { moonDirection, phaseLabel, sunDirection } from '../core/celestial';
import { smoothstep } from '../core/noise';
import { QualityManager, type QualityMode } from '../core/quality';
import { GradeShader, gradeUniforms } from '../shaders/grade';
import { waterUniforms } from '../shaders/water';
import { TREE_POSITION } from '../core/landscape';
import type { TreeScreen, UiState, VesperMode } from '../core/types';

const DAY_TARGET = 16.45;
const NIGHT_TARGET = 23.12;
const TRANSITION_MS = 3400;
const AUTO_DAY_SECONDS = 360;
const TREE_SPHERE = new Sphere(new Vector3(TREE_POSITION.x, 6.5, TREE_POSITION.z), 8.0);

const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

export class Experience {
  readonly ready: Promise<void>;
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly cameraRig: CameraRig;
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly tree: HollowTree;

  private readonly canvas: HTMLCanvasElement;
  private readonly sky: ReturnType<typeof buildSky>;
  private readonly mountains: ReturnType<typeof buildMountains>;
  private readonly vegetation: ReturnType<typeof buildVegetation>;
  private readonly river: ReturnType<typeof buildRiver>;
  private readonly birds: BirdFlock;
  private readonly fireflies: Fireflies;
  private readonly burst: FireflyBurst;
  private readonly atmosphere: ReturnType<typeof buildAtmosphere>;
  private readonly lighting: Lighting;
  private readonly quality: QualityManager;
  private readonly gradePass: ShaderPass;
  private readonly fxaaPass: ShaderPass;
  private shadowTick = 0;
  private readonly palette: Palette = createPalette();
  private readonly sunDir = new Vector3();
  private readonly moonDir = new Vector3();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly sphereHit = new Vector3();

  private readonly listeners = new Set<(state: UiState) => void>();
  private readonly treeScreen: TreeScreen = { visible: false, x: 0, y: 0 };
  private readonly treeWorldPoint = new Vector3(TREE_POSITION.x, 9.0, TREE_POSITION.z);

  private time = 17.67;
  private mode: VesperMode = 'day';
  private autoCycle = false;
  private transition: { from: number; to: number; start: number; duration: number } | null = null;
  private entered = false;
  private flare = 0;
  private cooldown = 0;
  private elapsed = 0;
  private fps = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private frameCount = 0;
  private drawCalls = 0;
  private triangles = 0;
  private readyResolved = false;
  private lastFrame = performance.now();
  private lastEmit = 0;
  private running = false;
  private contextLost = false;
  private pointerDown = { x: 0, y: 0, t: 0 };
  private treeHover = false;
  private pointer = { x: 0, y: 0 };
  private resolveReady!: () => void;
  private fullGrass = 0;
  private fullFireflies = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ready = new Promise<void>((resolve) => {
      this.resolveReady = resolve;
    });

    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.07;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.renderer.setClearColor(0x0a1822, 1);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.scene.fog = new FogExp2(0xcca98d, 0.0052);
    this.cameraRig = new CameraRig(canvas);
    this.cameraRig.setViewport(window.innerWidth, window.innerHeight);

    this.sky = buildSky();
    this.scene.add(this.sky.mesh);

    this.mountains = buildMountains();
    this.scene.add(this.mountains.group);

    const terrain = buildTerrain();
    this.scene.add(terrain.mesh);

    this.river = buildRiver();
    this.scene.add(this.river.group);

    this.tree = new HollowTree();
    this.scene.add(this.tree.group);

    this.vegetation = buildVegetation();
    this.scene.add(this.vegetation.group);

    this.birds = new BirdFlock();
    this.scene.add(this.birds.mesh);

    this.fireflies = new Fireflies(280);
    this.scene.add(this.fireflies.points);

    this.burst = new FireflyBurst(110);
    this.scene.add(this.burst.points);

    this.atmosphere = buildAtmosphere();
    this.scene.add(this.atmosphere.group);

    this.lighting = new Lighting(this.scene);

    this.fullGrass = this.vegetation.grass.count;
    this.fullFireflies = 280;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const renderTarget = new WebGLRenderTarget(width * dpr, height * dpr, {
      type: HalfFloatType
    });
    renderTarget.texture.name = 'vespervale-hdr';
    this.composer = new EffectComposer(this.renderer, renderTarget);
    const renderPass = new RenderPass(this.scene, this.cameraRig.camera);
    this.composer.addPass(renderPass);

    this.bloom = new UnrealBloomPass(new Vector2(width, height), 0.4, 0.55, 0.82);
    this.composer.addPass(this.bloom);

    this.gradePass = new ShaderPass(GradeShader);
    gradeUniforms.uVignette.value = 0.55;
    this.gradePass.uniforms.uVignette.value = 0.55;
    this.composer.addPass(this.gradePass);

    this.composer.addPass(new OutputPass());

    this.fxaaPass = new ShaderPass(FXAAShader);
    this.fxaaPass.material.uniforms.resolution.value.set(1 / (width * dpr), 1 / (height * dpr));
    this.composer.addPass(this.fxaaPass);

    this.quality = new QualityManager({
      renderer: this.renderer,
      composer: this.composer,
      bloom: this.bloom,
      setGrassCount: (count) => {
        this.vegetation.grass.count = Math.min(this.fullGrass, count);
      },
      setFireflyCount: (count) => {
        this.fireflies.points.geometry.setDrawRange(0, Math.min(this.fullFireflies, count));
      },
      width: () => window.innerWidth,
      height: () => window.innerHeight,
      onApplied: () => this.syncPixelRatio()
    });

    this.syncPixelRatio();
    this.onResize();
    this.applyEnvironment(performance.now());

    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('orientationchange', this.onResize, { passive: true });
    this.canvas.addEventListener('pointermove', this.onPointerMove, { passive: true });
    this.canvas.addEventListener('pointerdown', this.onPointerDown, { passive: true });
    this.canvas.addEventListener('pointerup', this.onPointerUp, { passive: true });
    this.canvas.addEventListener('pointerleave', this.onPointerLeave, { passive: true });
    this.canvas.addEventListener('dblclick', this.onDoubleClick);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.lastFrame = performance.now();
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrame = performance.now();
    requestAnimationFrame(this.animate);
    this.emit(true);
  }

  enter(): void {
    if (this.entered) return;
    this.entered = true;
    this.cameraRig.markInteraction();
    this.cameraRig.startIntro();
    this.emit(true);
  }

  subscribe(listener: (state: UiState) => void): () => void {
    this.listeners.add(listener);
    listener(this.uiState());
    return () => this.listeners.delete(listener);
  }

  setTime(hours: number): void {
    this.transition = null;
    this.autoCycle = false;
    this.time = ((hours % 24) + 24) % 24;
    this.mode = this.timeToMode(this.time);
    this.applyEnvironment(performance.now());
    this.emit(true);
  }

  setMode(mode: VesperMode, animate = false): void {
    if (mode === 'auto') {
      this.autoCycle = true;
      this.transition = null;
      this.mode = 'auto';
      this.emit(true);
      return;
    }
    const target = mode === 'day' ? DAY_TARGET : NIGHT_TARGET;
    this.autoCycle = false;
    this.mode = mode;
    if (Math.abs(this.shortestDistance(this.time, target)) < 0.12) {
      this.time = target;
      this.transition = null;
      this.applyEnvironment(performance.now());
      this.emit(true);
      return;
    }
    if (animate) {
      this.transition = {
        from: this.time,
        to: target,
        start: performance.now(),
        duration: TRANSITION_MS
      };
    } else {
      this.transition = null;
      this.time = target;
      this.applyEnvironment(performance.now());
    }
    this.emit(true);
  }

  toggleDayNight(): void {
    const isDay = this.time >= 5.4 && this.time < 19.7;
    this.setMode(isDay ? 'night' : 'day', true);
  }

  setAuto(enabled: boolean): void {
    this.autoCycle = enabled;
    this.transition = null;
    this.mode = enabled ? 'auto' : this.timeToMode(this.time);
    if (enabled) this.applyEnvironment(performance.now());
    this.emit(true);
  }

  setQuality(mode: QualityMode): void {
    this.quality.setMode(mode);
    this.emit(true);
  }

  resetCamera(): void {
    this.cameraRig.reset(false);
    this.emit(true);
  }

  getState(): { time: number; mode: string; quality: string; fps: number; drawCalls: number; triangles: number; ready: boolean } {
    return {
      time: Math.round(this.time * 1000) / 1000,
      mode: this.mode,
      quality: this.quality.mode,
      fps: Math.round(this.fps * 10) / 10,
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      ready: this.readyResolved
    };
  }

  getUiState(): UiState {
    return this.uiState();
  }

  private uiState(): UiState {
    return {
      time: this.time,
      phase: phaseLabel(this.time),
      mode: this.mode,
      autoCycle: this.autoCycle,
      quality: this.quality.mode,
      fps: this.fps,
      entered: this.entered,
      treeHover: this.treeHover,
      treeScreen: this.treeScreen,
      ready: this.readyResolved
    };
  }

  private emit(force = false): void {
    const now = performance.now();
    if (!force && now - this.lastEmit < 48) return;
    this.lastEmit = now;
    this.updateTreeScreen();
    const state = this.uiState();
    for (const listener of this.listeners) listener(state);
  }

  private animate = (now: number): void => {
    if (!this.running || this.contextLost) return;
    requestAnimationFrame(this.animate);

    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(0.08, Math.max(0.0001, rawDt));
    this.elapsed += dt;

    if (this.transition) {
      const t = Math.min(1, (now - this.transition.start) / this.transition.duration);
      const k = ease(t);
      this.time = this.transition.from + (this.transition.to - this.transition.from) * k;
      if (t >= 1) {
        this.time = this.transition.to;
        this.transition = null;
      }
    } else if (this.autoCycle) {
      this.time = (this.time + (dt * 24) / AUTO_DAY_SECONDS) % 24;
      this.mode = 'auto';
    }

    this.flare = Math.max(0, this.flare - dt * 0.5);
    this.cooldown = Math.max(0, this.cooldown - dt);

    this.applyEnvironment(now);
    this.cameraRig.update(now, this.entered);
    this.sky.mesh.position.copy(this.cameraRig.camera.position);

    const palette = this.palette;
    const night = 1 - smoothstep(-0.04, 0.08, this.sunDir.y);
    this.tree.update(this.elapsed, palette.lantern, this.flare, night);
    this.birds.update(this.elapsed, dt, night);
    this.fireflies.update(this.elapsed, palette.firefly * 0.9);
    this.burst.update(dt);
    updateAtmosphere(this.atmosphere, this.elapsed);
    waterUniforms.uTime.value = this.elapsed;
    waterUniforms.uLantern.value = palette.lantern * (1 + this.flare * 0.9);
    gradeUniforms.uTime.value = this.elapsed;

    this.shadowTick = (this.shadowTick + 1) % 3;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = this.shadowTick === 0;
    this.renderer.info.reset();
    this.composer.render(dt);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;

    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum > 0.65) {
      const measured = this.fpsFrames / this.fpsAccum;
      this.fps = this.fps > 0 ? this.fps * 0.45 + measured * 0.55 : measured;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      if (this.elapsed > 2.2) this.quality.consider(0.65, this.fps);
      this.quality.apply(false);
    }

    if (!this.readyResolved) {
      this.readyResolved = true;
      this.resolveReady();
      document.body.classList.add('is-ready');
    }

    this.frameCount++;
    this.emit(false);
  };

  private applyEnvironment(now: number): void {
    void now;
    const palette = samplePalette(this.time, this.palette);
    sunDirection(this.time, this.sunDir);
    moonDirection(this.time, this.moonDir);

    const night = 1 - smoothstep(-0.04, 0.08, this.sunDir.y);
    const sunVisible = smoothstep(-0.025, 0.02, this.sunDir.y);
    const moonVisible = smoothstep(-0.02, 0.03, this.moonDir.y) * (0.3 + 0.7 * night);

    paintSky(
      this.sky,
      palette,
      this.sunDir,
      this.moonDir,
      sunVisible,
      moonVisible,
      palette.stars,
      this.elapsed
    );

    const fog = this.scene.fog as FogExp2;
    fog.color.copy(palette.fog);
    fog.density = palette.fogDensity;
    this.renderer.setClearColor(palette.below, 1);
    this.renderer.toneMappingExposure = palette.exposure;

    this.lighting.update(palette, this.sunDir, this.moonDir);

    const water = waterUniforms;
    water.uShallow.value.copy(palette.waterShallow);
    water.uDeep.value.copy(palette.waterDeep);
    water.uHorizon.value.copy(palette.horizon);
    water.uZenith.value.copy(palette.zenith);
    water.uSunColor.value.copy(palette.sun);
    water.uMoonColor.value.copy(palette.moon);
    water.uSunDir.value.copy(this.sunDir);
    water.uMoonDir.value.copy(this.moonDir);
    water.uSunPower.value = palette.sunIntensity;
    water.uMoonPower.value = palette.moonIntensity;
    water.uFogColor.value.copy(palette.fog);
    water.uFogDensity.value = palette.fogDensity;
    water.uNight.value = night;

    this.vegetation.grassMaterial.color.copy(palette.grassTint);
    this.vegetation.fernMaterial.color.set('#6f7d51').multiply(palette.grassTint);
    this.vegetation.grassMaterial.emissive.copy(palette.hemiSky).multiplyScalar(0.035 * night);
    this.vegetation.fernMaterial.emissive.copy(palette.hemiSky).multiplyScalar(0.03 * night);

    paintAtmosphere(this.atmosphere, palette);

    const grade = this.gradePass.uniforms;
    grade.uShadow.value.copy(palette.gradeShadow);
    grade.uHighlight.value.copy(palette.gradeHigh);
    grade.uSplit.value = palette.split;
    grade.uSaturation.value = palette.saturation;
    grade.uContrast.value = palette.contrast;
    grade.uAspect.value = window.innerWidth / Math.max(1, window.innerHeight);
  }

  private syncPixelRatio(): void {
    const ratio = this.renderer.getPixelRatio();
    this.fireflies.material.uniforms.uPixelRatio.value = ratio;
    this.burst.material.uniforms.uPixelRatio.value = ratio;
    this.tree.lanternGlowMaterial.uniforms.uPixelRatio.value = ratio;
    const size = this.renderer.getDrawingBufferSize(new Vector2());
    this.fxaaPass.material.uniforms.resolution.value.set(1 / Math.max(1, size.x), 1 / Math.max(1, size.y));
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.cameraRig.setViewport(w, h);
    this.quality.apply(true);
    this.composer.setSize(w, h);
    this.fxaaPass.material.uniforms.resolution.value.set(1 / (w * this.renderer.getPixelRatio()), 1 / (h * this.renderer.getPixelRatio()));
    this.gradePass.uniforms.uAspect.value = w / Math.max(1, h);
    this.syncPixelRatio();
  };

  private onVisibilityChange = (): void => {
    if (!document.hidden) {
      this.lastFrame = performance.now();
    }
  };

  private setPointerFromEvent(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
    );
  }

  private pickTree(clientX: number, clientY: number): boolean {
    this.setPointerFromEvent(clientX, clientY);
    this.raycaster.setFromCamera(this.ndc, this.cameraRig.camera);
    return this.raycaster.ray.intersectSphere(TREE_SPHERE, this.sphereHit) !== null;
  }

  private onPointerMove = (event: PointerEvent): void => {
    this.pointer.x = event.clientX;
    this.pointer.y = event.clientY;
    if (!this.entered) return;
    const hover = this.pickTree(event.clientX, event.clientY);
    if (hover !== this.treeHover) {
      this.treeHover = hover;
      document.body.classList.toggle('is-tree-hover', hover);
    }
    if (hover) this.updateTreeScreen();
  };

  private onPointerDown = (event: PointerEvent): void => {
    this.pointerDown.x = event.clientX;
    this.pointerDown.y = event.clientY;
    this.pointerDown.t = performance.now();
    if (this.treeHover) {
      // let the orbit controls know this might become a drag, not a click
      this.cameraRig.markInteraction();
    }
  };

  private onPointerUp = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const dx = event.clientX - this.pointerDown.x;
    const dy = event.clientY - this.pointerDown.y;
    const moved = Math.hypot(dx, dy);
    const elapsed = performance.now() - this.pointerDown.t;
    if (moved > 8 || elapsed > 650 || !this.entered) return;
    if (this.pickTree(event.clientX, event.clientY)) {
      this.triggerTree();
    }
  };

  private onPointerLeave = (): void => {
    this.treeHover = false;
    document.body.classList.remove('is-tree-hover');
  };

  private onDoubleClick = (event: MouseEvent): void => {
    if (this.pickTree(event.clientX, event.clientY)) return;
    this.cameraRig.reset(false);
  };

  private triggerTree(): void {
    if (this.cooldown > 0) return;
    this.cooldown = 5.5;
    this.flare = 1;
    const origin = this.tree.openingCenter.clone().multiplyScalar(0.84).add(this.tree.group.position);
    origin.y += 0.9;
    this.burst.trigger(origin);
    this.birds.startleBurst();
    this.emit(true);
  }

  private updateTreeScreen(): void {
    if (!this.treeHover || !this.entered) {
      this.treeScreen.visible = false;
      return;
    }
    const projected = this.treeWorldPoint.clone().project(this.cameraRig.camera);
    const rect = this.canvas.getBoundingClientRect();
    const x = (projected.x * 0.5 + 0.5) * rect.width;
    const y = (-projected.y * 0.5 + 0.5) * rect.height;
    this.treeScreen.x = x;
    this.treeScreen.y = y;
    this.treeScreen.visible = projected.z > -1 && projected.z < 1;
  }

  private onContextLost = (event: Event): void => {
    event.preventDefault();
    this.contextLost = true;
    const notice = document.createElement('div');
    notice.className = 'context-notice';
    notice.innerHTML = '<span>THE VALLEY IS RETURNING</span>';
    document.body.appendChild(notice);
    document.body.classList.add('is-context-lost');
  };

  private onContextRestored = (): void => {
    const notice = document.querySelector('.context-notice');
    if (notice) notice.remove();
    document.body.classList.remove('is-context-lost');
    window.location.reload();
  };

  private timeToMode(time: number): VesperMode {
    return time >= 5.4 && time < 19.7 ? 'day' : 'night';
  }

  private shortestDistance(a: number, b: number): number {
    let d = b - a;
    if (d > 12) d -= 24;
    if (d < -12) d += 24;
    return d;
  }
}
