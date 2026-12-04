import { PerspectiveCamera, Spherical, Vector3 } from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { clamp, damp, easeInOutCubic } from '../core/math';

/** The hero frame: the horizon sits near 56% down the screen, the tree left of centre. */
export const HERO_TARGET = new Vector3(-2.5, 7.6, -30);
export const HERO_EYE = new Vector3(1.5, 4.0, 30);
/** Portrait frame: the same view translated so the Hollow Tree sits near the middle of a narrow screen. */
export const PORTRAIT_TARGET = new Vector3(-12, 8.5, -30);
export const PORTRAIT_EYE = new Vector3(-12, 6.2, 10);
const INTRO_SECONDS = 5.2;
const RESET_SECONDS = 1.6;
const IDLE_AFTER = 3.5;

export interface CameraRig {
  readonly controls: OrbitControls;
  readonly introActive: boolean;
  setMotion(scale: number): void;
  setFrameScale(scale: number): void;
  setPortrait(t: number): void;
  setPointer(nx: number, ny: number): void;
  noteActivity(elapsed: number): void;
  startIntro(reduced: boolean): void;
  reset(animated: boolean): void;
  update(dt: number, elapsed: number): void;
}

/** Orbit controls plus the intro dolly, the reset tween and idle drift. */
export function createCameraRig(camera: PerspectiveCamera, dom: HTMLElement, ignoreDblClick: (e: MouseEvent) => boolean): CameraRig {
  const controls = new OrbitControls(camera, dom);
  controls.target.copy(HERO_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 20;
  controls.maxDistance = 118;
  controls.minPolarAngle = 0.95;
  controls.maxPolarAngle = 1.66;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.8;

  let motion = 1;
  let frameScale = 1;
  let drift = 0;
  let lastActivity = 0;
  let parallaxX = 0;
  let parallaxY = 0;
  let parallaxTX = 0;
  let parallaxTY = 0;
  let intro: { t0: number; from: Spherical; to: Spherical; elapsedAt: number } | null = null;
  let tween: { t0: number; fromPos: Vector3; fromTarget: Vector3; toPos: Vector3; toTarget: Vector3 } | null = null;
  const tmpV = new Vector3();
  const tmpS = new Spherical();
  let lastElapsed = 0;
  // Live hero pose: the desktop frame, blended toward the portrait frame by `portrait` (0..1).
  let portrait = 0;
  const tgt = new Vector3().copy(HERO_TARGET);
  const eyeAt = new Vector3().copy(HERO_EYE);
  const refreshHero = (): void => {
    tgt.lerpVectors(HERO_TARGET, PORTRAIT_TARGET, portrait);
    eyeAt.lerpVectors(HERO_EYE, PORTRAIT_EYE, portrait);
  };
  refreshHero();

  const heroPos = (): Vector3 => tmpV.copy(eyeAt).sub(tgt).multiplyScalar(frameScale).add(tgt).clone();
  const heroSpherical = (): Spherical => {
    const off = new Vector3().copy(eyeAt).sub(tgt).multiplyScalar(frameScale);
    return new Spherical().setFromVector3(off);
  };

  camera.position.copy(heroPos());
  controls.update();

  dom.addEventListener('dblclick', (e) => {
    if (ignoreDblClick(e)) return;
    rig.reset(true);
  });

  const rig: CameraRig = {
    controls,
    get introActive() {
      return intro !== null;
    },
    setMotion(scale) {
      motion = scale;
    },
    setFrameScale(scale) {
      frameScale = scale;
    },
    setPortrait(t) {
      portrait = clamp(t, 0, 1);
      refreshHero();
    },
    setPointer(nx, ny) {
      parallaxTX = clamp(nx, -1, 1) * 0.9;
      parallaxTY = clamp(ny, -1, 1) * 0.35;
    },
    noteActivity(elapsed) {
      lastActivity = elapsed;
    },
    startIntro(reduced) {
      refreshHero();
      tween = null;
      if (reduced) {
        controls.enabled = true;
        camera.position.copy(heroPos());
        controls.target.copy(tgt);
        controls.update();
        intro = null;
        return;
      }
      const to = heroSpherical();
      const from = new Spherical(150, 1.52, -0.8);
      intro = { t0: lastElapsed, from, to, elapsedAt: 0 };
      controls.enabled = false;
    },
    reset(animated) {
      refreshHero();
      intro = null;
      if (!animated) {
        controls.enabled = true;
        camera.position.copy(heroPos());
        controls.target.copy(tgt);
        controls.update();
        return;
      }
      controls.enabled = false;
      tween = {
        t0: lastElapsed,
        fromPos: camera.position.clone(),
        fromTarget: controls.target.clone(),
        toPos: heroPos(),
        toTarget: tgt.clone(),
      };
    },
    update(dt, elapsed) {
      refreshHero();
      lastElapsed = elapsed;
      if (intro) {
        const p = clamp((elapsed - intro.t0) / INTRO_SECONDS, 0, 1);
        const e = easeInOutCubic(p);
        tmpS.set(
          intro.from.radius + (intro.to.radius - intro.from.radius) * e,
          intro.from.phi + (intro.to.phi - intro.from.phi) * e,
          intro.from.theta + (intro.to.theta - intro.from.theta) * e,
        );
        controls.target.copy(tgt);
        camera.position.copy(tgt).add(new Vector3().setFromSpherical(tmpS));
        camera.lookAt(tgt);
        if (p >= 1) {
          intro = null;
          controls.enabled = true;
          controls.update();
        }
        return;
      }
      if (tween) {
        const p = clamp((elapsed - tween.t0) / RESET_SECONDS, 0, 1);
        const e = easeInOutCubic(p);
        camera.position.lerpVectors(tween.fromPos, tween.toPos, e);
        controls.target.lerpVectors(tween.fromTarget, tween.toTarget, e);
        camera.lookAt(controls.target);
        if (p >= 1) {
          tween = null;
          controls.enabled = true;
          controls.update();
        }
        return;
      }

      const idle = elapsed - lastActivity > IDLE_AFTER ? 1 : 0;
      drift = damp(drift, idle, 1.1, dt);
      parallaxX = damp(parallaxX, parallaxTX, 3, dt);
      parallaxY = damp(parallaxY, parallaxTY, 3, dt);
      const breathe = motion * drift;
      controls.target.set(
        tgt.x + (Math.sin(elapsed * 0.11) * 0.7 + parallaxX) * breathe + parallaxX * (1 - drift) * 0.5,
        tgt.y + (Math.sin(elapsed * 0.07 + 1) * 0.22 + parallaxY) * breathe + parallaxY * (1 - drift) * 0.5,
        tgt.z + Math.cos(elapsed * 0.09) * 0.6 * breathe,
      );
      controls.update(dt);
      if (camera.position.y < 1.4) camera.position.y = 1.4;
    },
  };

  return rig;
}
