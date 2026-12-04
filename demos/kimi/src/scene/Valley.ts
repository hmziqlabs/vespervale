import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { gradeShader } from '../shaders/grade';
import { TimeController } from '../core/TimeController';
import { createAtmosphere, updateAtmosphere } from './atmosphere';
import { Environment } from './Environment';
import { Mountains } from './Mountains';
import { Terrain } from './Terrain';
import { River } from './River';
import { HollowTree } from './HollowTree';
import { Vegetation } from './Vegetation';
import { Birds } from './Birds';
import { Fireflies } from './Fireflies';
import type { DayMode, FrameContext, Quality, WorldModule } from './types';

interface ValleyCallbacks {
  onReady: () => void;
  onTick: (time: number, mode: DayMode) => void;
  onTreeHover: (x: number, y: number) => void;
  onTreeActivated: () => void;
  onActivity: () => void;
}

export class Valley {
  readonly time = new TimeController();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloomPass: UnrealBloomPass;
  private readonly gradePass: ShaderPass;
  private readonly atmosphere = createAtmosphere();
  private readonly modules: WorldModule[] = [];
  private readonly tree: HollowTree;
  private readonly birds: Birds;
  private readonly fireflies: Fireflies;
  private readonly reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly mobile = window.matchMedia('(max-width: 700px)').matches;
  private framingMobile = this.mobile;
  private readonly heroCamera = new THREE.Vector3();
  private readonly heroTarget = new THREE.Vector3();
  private readonly introStart = new THREE.Vector3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly frameContext: FrameContext;
  private readonly callbacks: ValleyCallbacks;
  private selectedQuality: Quality = 'auto';
  private effectiveQuality: 'high' | 'low' = 'high';
  private pixelRatio = 1;
  private previousFrame = 0;
  private elapsed = 0;
  private ready = false;
  private fps = 60;
  private fpsFrames = 0;
  private fpsTime = 0;
  private lowFpsWindows = 0;
  private tickTime = 0;
  private interacting = false;
  private introActive = false;
  private introElapsed = 0;
  private lastInteraction = 0;
  private pointerDown = new THREE.Vector2();
  private lastHoverCheck = 0;
  private lastTreeTrigger = -100;
  private drawCalls = 0;
  private triangles = 0;

  constructor(canvas: HTMLCanvasElement, callbacks: ValleyCallbacks) {
    this.callbacks = callbacks;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    this.heroCamera.set(...(this.mobile ? [20, 14, 68] : [20, 12, 45]) as [number, number, number]);
    this.heroTarget.set(...(this.mobile ? [-8, 8, -9] : [-2, 8, -16]) as [number, number, number]);
    this.camera = new THREE.PerspectiveCamera(this.mobile ? 47 : 43, window.innerWidth / window.innerHeight, 0.1, 420);
    this.camera.position.copy(this.heroCamera).add(new THREE.Vector3(2.5, 1.7, 5));
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(this.heroTarget);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 31;
    this.controls.maxDistance = this.mobile ? 108 : 82;
    this.controls.minPolarAngle = 0.88;
    this.controls.maxPolarAngle = 1.48;
    this.controls.minAzimuthAngle = -0.42;
    this.controls.maxAzimuthAngle = 0.88;
    this.controls.autoRotateSpeed = 0.075;
    this.controls.rotateSpeed = 0.42;
    this.controls.zoomSpeed = 0.65;
    this.controls.update();
    this.controls.addEventListener('start', () => {
      this.interacting = true;
      this.introActive = false;
      this.noteInteraction();
    });
    this.controls.addEventListener('end', () => {
      this.interacting = false;
      this.noteInteraction();
    });

    this.applyPixelRatio();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const environment = new Environment(this.scene, this.camera);
    this.modules.push(environment, new Mountains(this.scene), new Terrain(this.scene), new River(this.scene));
    this.tree = new HollowTree(this.scene, this.pixelRatio);
    this.modules.push(this.tree);
    const vegetation = new Vegetation(this.scene, this.mobile);
    this.modules.push(vegetation);
    this.birds = new Birds(this.scene);
    this.modules.push(this.birds);
    this.fireflies = new Fireflies(this.scene, this.pixelRatio);
    this.modules.push(this.fireflies);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.28, 0.48, 0.82);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.gradePass = new ShaderPass(gradeShader);
    this.composer.addPass(this.gradePass);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.gradePass.uniforms.uResolution.value = new THREE.Vector2(window.innerWidth * this.pixelRatio, window.innerHeight * this.pixelRatio);

    this.frameContext = {
      elapsed: 0,
      delta: 0,
      atmosphere: this.atmosphere,
      pixelRatio: this.pixelRatio,
      reducedMotion: this.reducedMotion,
    };
    updateAtmosphere(this.atmosphere, this.time.current);
    this.bindPointerEvents(canvas);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => { this.previousFrame = 0; });
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      const message = document.querySelector<HTMLElement>('#webgl-message');
      if (message) message.hidden = false;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      const message = document.querySelector<HTMLElement>('#webgl-message');
      if (message) message.hidden = true;
      this.previousFrame = 0;
    });
    this.renderer.setAnimationLoop((now) => this.animate(now));
    window.addEventListener('pagehide', () => {
      this.renderer.setAnimationLoop(null);
      this.controls.dispose();
    }, { once: true });
  }

  setTime(hour: number): void {
    this.time.setTime(hour);
    this.callbacks.onTick(this.time.current, this.time.mode);
  }

  setMode(mode: DayMode): void {
    this.time.setMode(mode);
    this.callbacks.onTick(this.time.current, this.time.mode);
  }

  setQuality(quality: Quality): void {
    this.selectedQuality = quality;
    this.lowFpsWindows = 0;
    this.applyEffectiveQuality(quality === 'low' ? 'low' : 'high');
  }

  resetCamera(): void {
    this.introActive = false;
    this.camera.position.copy(this.heroCamera);
    this.controls.target.copy(this.heroTarget);
    this.controls.update();
    this.noteInteraction();
  }

  startIntro(): void {
    if (this.reducedMotion) {
      this.resetCamera();
      return;
    }
    this.introStart.copy(this.camera.position);
    this.introElapsed = 0;
    this.introActive = true;
  }

  noteInteraction(): void {
    this.lastInteraction = this.elapsed;
    this.callbacks.onActivity();
  }

  getState(): { time: number; mode: string; quality: string; fps: number; drawCalls: number; triangles: number; ready: boolean } {
    return {
      time: this.time.current,
      mode: this.time.mode,
      quality: this.selectedQuality,
      fps: Math.round(this.fps),
      drawCalls: this.drawCalls,
      triangles: this.triangles,
      ready: this.ready,
    };
  }

  private applyPixelRatio(): void {
    const cap = this.effectiveQuality === 'low' ? 1 : this.mobile ? 1.5 : 2;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(this.pixelRatio);
  }

  private applyEffectiveQuality(quality: 'high' | 'low'): void {
    this.effectiveQuality = quality;
    this.applyPixelRatio();
    this.modules.forEach((module) => module.setQuality?.(quality));
    this.bloomPass.strength = quality === 'low' ? 0.2 : 0.28;
    this.resize();
  }

  private resize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const nextFramingMobile = width <= 700;
    if (nextFramingMobile !== this.framingMobile) {
      this.framingMobile = nextFramingMobile;
      this.heroCamera.set(...(nextFramingMobile ? [20, 14, 68] : [20, 12, 45]) as [number, number, number]);
      this.heroTarget.set(...(nextFramingMobile ? [-8, 8, -9] : [-2, 8, -16]) as [number, number, number]);
      this.camera.fov = nextFramingMobile ? 47 : 43;
      this.controls.maxDistance = nextFramingMobile ? 108 : 82;
      this.camera.position.copy(this.heroCamera);
      this.controls.target.copy(this.heroTarget);
      this.controls.update();
    }
    this.camera.aspect = width / Math.max(height, 1);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setPixelRatio(this.pixelRatio);
    this.composer.setSize(width, height);
    this.gradePass.uniforms.uResolution.value = new THREE.Vector2(width * this.pixelRatio, height * this.pixelRatio);
  }

  private animate(now: number): void {
    const rawDelta = this.previousFrame === 0 ? 1 / 60 : Math.max(0.001, (now - this.previousFrame) / 1000);
    this.previousFrame = now;
    if (document.hidden) return;
    const delta = Math.min(rawDelta, 0.05);
    const wallDelta = Math.min(rawDelta, 0.5);
    this.elapsed += delta;
    this.time.update(wallDelta);
    updateAtmosphere(this.atmosphere, this.time.current);

    if (this.introActive) {
      this.introElapsed += wallDelta;
      const progress = Math.min(1, this.introElapsed / 4.2);
      const eased = 1 - Math.pow(1 - progress, 3);
      this.camera.position.lerpVectors(this.introStart, this.heroCamera, eased);
      this.controls.target.lerp(this.heroTarget, 0.08);
      if (progress >= 1) this.introActive = false;
    }
    this.controls.autoRotate = !this.reducedMotion && !this.interacting && !this.introActive && this.elapsed - this.lastInteraction > 5;
    this.controls.update(delta);

    this.frameContext.elapsed = this.elapsed;
    this.frameContext.delta = delta;
    this.frameContext.pixelRatio = this.pixelRatio;
    for (const module of this.modules) module.update(this.frameContext);
    this.gradePass.uniforms.uTime.value = this.elapsed;
    this.gradePass.uniforms.uNight.value = this.atmosphere.night;
    this.gradePass.uniforms.uDusk.value = this.atmosphere.dusk;
    this.renderer.info.reset();
    this.composer.render(delta);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;

    this.fpsFrames += 1;
    this.fpsTime += rawDelta;
    this.tickTime += delta;
    if (this.tickTime > 0.12) {
      this.callbacks.onTick(this.time.current, this.time.mode);
      this.tickTime = 0;
    }
    if (this.fpsTime >= 1) {
      this.fps = this.fpsFrames / this.fpsTime;
      if (this.selectedQuality === 'auto' && this.elapsed > 4) {
        this.lowFpsWindows = this.fps < 29 ? this.lowFpsWindows + 1 : Math.max(0, this.lowFpsWindows - 1);
        if (this.lowFpsWindows >= 3 && this.effectiveQuality !== 'low') this.applyEffectiveQuality('low');
      }
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
    if (!this.ready) {
      this.ready = true;
      this.callbacks.onReady();
    }
  }

  private bindPointerEvents(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointerdown', (event) => {
      this.pointerDown.set(event.clientX, event.clientY);
    });
    canvas.addEventListener('pointerup', (event) => {
      if (this.pointerDown.distanceTo(new THREE.Vector2(event.clientX, event.clientY)) > 7) return;
      if (this.hitTree(event.clientX, event.clientY) && this.elapsed - this.lastTreeTrigger > 2.4) {
        this.lastTreeTrigger = this.elapsed;
        this.tree.trigger();
        this.fireflies.trigger();
        this.birds.takeoff();
        this.callbacks.onTreeActivated();
      }
    });
    canvas.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || this.interacting || performance.now() - this.lastHoverCheck < 90) return;
      this.lastHoverCheck = performance.now();
      const hit = this.hitTree(event.clientX, event.clientY);
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      if (hit) this.callbacks.onTreeHover(event.clientX, event.clientY);
    });
    canvas.addEventListener('dblclick', (event) => {
      if (!this.hitTree(event.clientX, event.clientY)) this.resetCamera();
    });
  }

  private hitTree(clientX: number, clientY: number): boolean {
    this.pointer.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObject(this.tree.group, true).length > 0;
  }
}
