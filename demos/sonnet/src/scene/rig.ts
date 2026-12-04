import { PerspectiveCamera, Vector3 } from 'three';
import { clamp, lerp, smootherstep } from './util';

interface Pose {
  theta: number;
  phi: number;
  radius: number;
}

const TARGET_BASE = new Vector3(-1, 6.8, -10);
const HERO: Pose = { theta: 0.09, phi: 1.63, radius: 51 };
const INTRO_START: Pose = { theta: -0.36, phi: 1.43, radius: 68 };
const PHI_MIN = 1.3;
const PHI_MAX = 1.645;
const THETA_MIN = -0.6;
const THETA_MAX = 0.8;

/** Damped orbit rig with idle drift, pointer parallax, an intro dolly and a resettable hero frame. */
export class CameraRig {
  readonly camera: PerspectiveCamera;
  private cur: Pose = { ...INTRO_START };
  private vel: Pose = { theta: 0, phi: 0, radius: 0 };
  private fit = 1;
  private readonly target = TARGET_BASE.clone();
  private intro = { active: false, t: 0, dur: 6, from: { ...INTRO_START } as Pose };
  private reset = { active: false, t: 0, from: { ...HERO } as Pose };
  private entered = false;
  private idle = 0;
  private reduced = false;
  private px = 0;
  private py = 0;
  private spx = 0;
  private spy = 0;
  private dragging = false;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private downAt = { x: 0, y: 0, t: 0 };
  onTap: ((x: number, y: number) => void) | null = null;
  onDoubleTap: ((x: number, y: number) => void) | null = null;
  onHover: ((x: number, y: number) => void) | null = null;
  onInteract: (() => void) | null = null;
  private lastTap = 0;
  private readonly cleanup: (() => void)[] = [];
  private readonly tmp = new Vector3();

  constructor(camera: PerspectiveCamera, private readonly dom: HTMLElement) {
    this.camera = camera;
    this.bind();
  }

  setReducedMotion(r: boolean): void {
    this.reduced = r;
    if (r) this.cur = { ...HERO };
  }

  /** Portrait screens pull the camera back so the tree and river still fit. */
  setAspect(aspect: number): void {
    const raw = clamp(1.2 / aspect, 1, 2.6);
    const portrait = clamp((raw - 1) / 1.6, 0, 1);
    this.fit = Math.pow(raw, 0.36);
    this.camera.fov = lerp(42, 66, portrait);
    this.target.x = lerp(TARGET_BASE.x, -7, portrait);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  private clampPose(p: Pose): void {
    p.theta = clamp(p.theta, THETA_MIN, THETA_MAX);
    p.phi = clamp(p.phi, PHI_MIN, PHI_MAX);
    p.radius = clamp(p.radius, 15 * this.fit, 70 * this.fit);
  }

  private hero(): Pose {
    return { theta: HERO.theta, phi: HERO.phi, radius: HERO.radius * this.fit };
  }

  /** Called when the veil is dismissed. */
  enter(): void {
    if (this.entered) return;
    this.entered = true;
    if (this.reduced) {
      this.cur = this.hero();
      return;
    }
    const h = this.hero();
    this.intro = { active: true, t: 0, dur: 6.5, from: { ...this.cur } };
    this.intro.from.radius = Math.max(this.cur.radius, h.radius * 1.4);
    this.reset.active = false;
  }

  /** Start the camera at the pre-intro pose (used before the veil is dismissed). */
  holdPreIntro(): void {
    if (this.reduced) this.cur = this.hero();
    else this.cur = { theta: INTRO_START.theta, phi: INTRO_START.phi, radius: INTRO_START.radius * this.fit };
  }

  resetCamera(animated = true): void {
    this.intro.active = false;
    if (!animated || this.reduced) {
      this.cur = this.hero();
      this.vel = { theta: 0, phi: 0, radius: 0 };
      return;
    }
    this.reset = { active: true, t: 0, from: { ...this.cur } };
    this.vel = { theta: 0, phi: 0, radius: 0 };
  }

  private interrupt(): void {
    this.idle = 0;
    if (this.intro.active) this.intro.active = false;
    if (this.reset.active) this.reset.active = false;
    this.onInteract?.();
  }

  private bind(): void {
    const d = this.dom;
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, ev: K | string, fn: (e: never) => void, opt?: AddEventListenerOptions): void => {
      el.addEventListener(ev, fn as EventListener, opt);
      this.cleanup.push(() => el.removeEventListener(ev, fn as EventListener));
    };
    on(d, 'pointerdown', ((e: PointerEvent) => {
      d.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.dragging = true;
      this.downAt = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (this.pointers.size === 2) this.pinch = this.pinchDist();
      this.interrupt();
      d.style.cursor = 'grabbing';
    }) as never);
    on(d, 'pointermove', ((e: PointerEvent) => {
      const w = d.clientWidth || 1;
      const h = d.clientHeight || 1;
      this.px = (e.clientX / w) * 2 - 1;
      this.py = (e.clientY / h) * 2 - 1;
      const prev = this.pointers.get(e.pointerId);
      if (!prev) {
        if (e.pointerType === 'mouse') this.onHover?.(e.clientX, e.clientY);
        return;
      }
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      prev.x = e.clientX;
      prev.y = e.clientY;
      if (this.pointers.size === 1) {
        this.vel.theta -= dx * 0.0019 * (this.cur.radius / 37) ** 0.3;
        this.vel.phi -= dy * 0.0014;
        this.cur.theta -= dx * 0.0016;
        this.cur.phi -= dy * 0.0012;
      } else if (this.pointers.size === 2) {
        const dist = this.pinchDist();
        if (this.pinch > 0) this.cur.radius *= clamp(this.pinch / dist, 0.9, 1.1);
        this.pinch = dist;
      }
      this.interrupt();
    }) as never);
    const up = (e: PointerEvent): void => {
      const had = this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = 0;
      if (this.pointers.size === 0) {
        this.dragging = false;
        d.style.cursor = '';
      }
      if (had && e.type === 'pointerup') {
        const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
        const dt = performance.now() - this.downAt.t;
        if (moved < 6 && dt < 450) {
          const now = performance.now();
          if (now - this.lastTap < 320) {
            this.onDoubleTap?.(e.clientX, e.clientY);
            this.lastTap = 0;
          } else {
            this.lastTap = now;
            this.onTap?.(e.clientX, e.clientY);
          }
        }
      }
    };
    on(d, 'pointerup', up as never);
    on(d, 'pointercancel', up as never);
    on(d, 'wheel', ((e: WheelEvent) => {
      e.preventDefault();
      this.cur.radius *= Math.exp(clamp(e.deltaY, -120, 120) * 0.0011);
      this.interrupt();
    }) as never, { passive: false });
  }

  private pinchDist(): number {
    const pts = [...this.pointers.values()];
    return pts.length < 2 ? 0 : Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  update(dt: number, time: number): void {
    const hero = this.hero();
    if (this.intro.active) {
      this.intro.t += dt;
      const k = smootherstep(this.intro.t / this.intro.dur);
      this.cur.theta = lerp(this.intro.from.theta, hero.theta, k);
      this.cur.phi = lerp(this.intro.from.phi, hero.phi, k);
      this.cur.radius = lerp(this.intro.from.radius, hero.radius, k);
      if (this.intro.t >= this.intro.dur) this.intro.active = false;
    } else if (this.reset.active) {
      this.reset.t += dt;
      const k = smootherstep(this.reset.t / 1.4);
      this.cur.theta = lerp(this.reset.from.theta, hero.theta, k);
      this.cur.phi = lerp(this.reset.from.phi, hero.phi, k);
      this.cur.radius = lerp(this.reset.from.radius, hero.radius, k);
      if (this.reset.t >= 1.4) this.reset.active = false;
    } else {
      // inertia
      if (!this.dragging) {
        this.cur.theta += this.vel.theta;
        this.cur.phi += this.vel.phi;
      }
      const damp = Math.exp(-dt * 6.5);
      this.vel.theta *= damp;
      this.vel.phi *= damp;
      if (this.entered) this.clampPose(this.cur);
      this.idle += dt;
    }
    if (this.intro.active || this.reset.active) this.clampPose(this.cur);

    // gentle drift while idle, parallax from the pointer, a slow breath
    const drift = this.reduced ? 0 : !this.entered ? 1 : clamp((this.idle - 2.5) / 4, 0, 1);
    this.spx = lerp(this.spx, this.px, 1 - Math.exp(-dt * 2.2));
    this.spy = lerp(this.spy, this.py, 1 - Math.exp(-dt * 2.2));
    const par = this.reduced ? 0 : 1;
    const th = this.cur.theta + drift * 0.05 * Math.sin(time * 0.065) - this.spx * 0.012 * par;
    const ph = this.cur.phi + drift * 0.012 * Math.sin(time * 0.05 + 1.3) + this.spy * 0.006 * par;
    const rad = this.cur.radius * (1 + (this.reduced ? 0 : 0.006 * Math.sin(time * 0.37)));
    const sp = Math.sin(ph);
    const TARGET = this.target;
    this.camera.position.set(TARGET.x + rad * sp * Math.sin(th), TARGET.y + rad * Math.cos(ph), TARGET.z + rad * sp * Math.cos(th));
    if (this.camera.position.y < 2.2) this.camera.position.y = 2.2;
    this.tmp.copy(TARGET);
    this.tmp.y += this.reduced ? 0 : Math.sin(time * 0.3) * 0.05;
    this.camera.lookAt(this.tmp);
  }

  dispose(): void {
    this.cleanup.forEach((f) => f());
  }
}
