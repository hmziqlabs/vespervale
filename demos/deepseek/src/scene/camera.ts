import { PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const HERO_DESKTOP = { pos: new Vector3(3.8, 5.6, 35), target: new Vector3(-2.5, 7.2, -6), fov: 40 };
const HERO_MOBILE = { pos: new Vector3(3.0, 7.3, 41), target: new Vector3(-4.8, 9.4, -6), fov: 64 };
const HERO_TABLET = { pos: new Vector3(4.2, 6.2, 38), target: new Vector3(-2.8, 8.2, -6), fov: 48 };

const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

interface FlyState {
  fromPos: Vector3;
  fromTarget: Vector3;
  toPos: Vector3;
  toTarget: Vector3;
  start: number;
  duration: number;
  kind: 'intro' | 'reset';
}

export class CameraRig {
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  private hero = { pos: HERO_DESKTOP.pos.clone(), target: HERO_DESKTOP.target.clone(), fov: HERO_DESKTOP.fov };
  private fly: FlyState | null = null;
  private lastInteraction = performance.now();
  private moved = false;
  private introPlayed = false;
  private readonly reducedMotion: boolean;
  private viewportWidth = window.innerWidth;
  private viewportHeight = window.innerHeight;

  constructor(dom: HTMLElement) {
    this.camera = new PerspectiveCamera(HERO_DESKTOP.fov, window.innerWidth / window.innerHeight, 0.1, 900);
    this.camera.position.copy(HERO_DESKTOP.pos).add(new Vector3(2.4, 3.4, 9.5));
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.target.copy(HERO_DESKTOP.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.rotateSpeed = 0.48;
    this.controls.zoomSpeed = 0.62;
    this.controls.enablePan = false;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 62;
    this.controls.minPolarAngle = 0.44;
    // Hero framing looks slightly upward from below the orbit target, so the
    // lower clamp must allow a polar angle just past horizontal.
    this.controls.maxPolarAngle = 1.66;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.22;
    this.controls.update();

    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.controls.addEventListener('start', () => {
      this.lastInteraction = performance.now();
      this.moved = true;
      this.controls.autoRotate = false;
      if (this.fly?.kind === 'intro') this.finishFly();
    });
    this.controls.addEventListener('end', () => {
      this.lastInteraction = performance.now();
    });
    dom.addEventListener('wheel', () => {
      this.lastInteraction = performance.now();
      if (this.fly?.kind === 'intro') this.finishFly();
    }, { passive: true });
    dom.addEventListener('pointerdown', () => {
      this.lastInteraction = performance.now();
      if (this.fly?.kind === 'intro') this.finishFly();
    });
  }

  setViewport(width: number, height: number): void {
    this.viewportWidth = width;
    this.viewportHeight = height;
    const aspect = width / Math.max(1, height);
    const next = aspect < 0.82 ? HERO_MOBILE : aspect < 1.18 ? HERO_TABLET : HERO_DESKTOP;
    this.hero.pos.copy(next.pos);
    this.hero.target.copy(next.target);
    this.hero.fov = next.fov;
    this.camera.aspect = aspect;
    this.camera.fov = next.fov;
    this.camera.updateProjectionMatrix();
    if (!this.moved && !this.fly) {
      this.controls.target.copy(this.hero.target);
      if (this.introPlayed) {
        this.camera.position.copy(this.hero.pos);
      } else {
        this.camera.position.copy(this.hero.pos).add(new Vector3(2.2, 3.0, 8.5));
      }
      this.controls.update();
    }
  }

  get isMobileViewport(): boolean {
    return this.viewportWidth / Math.max(1, this.viewportHeight) < 0.82;
  }

  startIntro(): void {
    if (this.introPlayed) return;
    this.introPlayed = true;
    if (this.reducedMotion) {
      this.finishFly();
      this.camera.position.copy(this.hero.pos);
      this.controls.target.copy(this.hero.target);
      this.controls.update();
      return;
    }
    const fromPos = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    this.fly = {
      fromPos,
      fromTarget,
      toPos: this.hero.pos.clone(),
      toTarget: this.hero.target.clone(),
      start: performance.now(),
      duration: 4300,
      kind: 'intro'
    };
    this.controls.enabled = false;
    this.controls.autoRotate = false;
  }

  reset(immediate = false): void {
    if (immediate || this.reducedMotion) {
      this.fly = null;
      this.controls.enabled = true;
      this.camera.position.copy(this.hero.pos);
      this.controls.target.copy(this.hero.target);
      this.controls.update();
      this.moved = false;
      return;
    }
    this.fly = {
      fromPos: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
      toPos: this.hero.pos.clone(),
      toTarget: this.hero.target.clone(),
      start: performance.now(),
      duration: 1750,
      kind: 'reset'
    };
    this.controls.enabled = false;
    this.controls.autoRotate = false;
  }

  private finishFly(): void {
    if (!this.fly) return;
    this.camera.position.copy(this.fly.toPos);
    this.controls.target.copy(this.fly.toTarget);
    this.camera.lookAt(this.controls.target);
    this.fly = null;
    this.controls.enabled = true;
    this.moved = false;
    this.lastInteraction = performance.now();
    this.controls.update();
  }

  update(now: number, entered: boolean): void {
    if (this.fly) {
      const t = Math.min(1, (now - this.fly.start) / this.fly.duration);
      const k = ease(t);
      this.camera.position.lerpVectors(this.fly.fromPos, this.fly.toPos, k);
      this.controls.target.lerpVectors(this.fly.fromTarget, this.fly.toTarget, k);
      this.camera.lookAt(this.controls.target);
      if (t >= 1) this.finishFly();
      return;
    }

    const idle = !entered || now - this.lastInteraction > 10000;
    this.controls.autoRotate = idle && !this.reducedMotion;
    this.controls.autoRotateSpeed = entered ? (this.isMobileViewport ? 0.16 : 0.22) : 0.1;
    this.controls.update();
  }

  get heroPosition(): Vector3 {
    return this.hero.pos;
  }

  get heroTarget(): Vector3 {
    return this.hero.target;
  }

  markInteraction(): void {
    this.lastInteraction = performance.now();
    this.controls.autoRotate = false;
  }

}
