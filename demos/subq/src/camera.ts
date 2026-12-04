import * as THREE from 'three';

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  update: (dt: number, time: number) => void;
  reset: () => void;
  onTap: (cb: (ndc: THREE.Vector2) => void) => void;
  dispose: () => void;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function createCameraRig(canvas: HTMLCanvasElement): CameraRig {
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 2000);
  const target = new THREE.Vector3(0, 9.8, -14);

  const state = {
    azimuth: 0.04,
    polar: 1.44,
    radius: 36,
    tAzimuth: 0.04,
    tPolar: 1.44,
    tRadius: 36,
  };

  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let downX = 0;
  let downY = 0;
  let moved = 0;
  let tapCb: ((ndc: THREE.Vector2) => void) | null = null;
  let idle = 0;

  const onDown = (e: PointerEvent) => {
    dragging = true;
    lastX = downX = e.clientX;
    lastY = downY = e.clientY;
    moved = 0;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    state.tAzimuth = clamp(state.tAzimuth - dx * 0.004, -0.62, 0.62);
    state.tPolar = clamp(state.tPolar - dy * 0.003, 1.15, 1.52);
    idle = 0;
  };
  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (moved < 6 && tapCb) {
      const ndc = new THREE.Vector2(
        (e.clientX / window.innerWidth) * 2 - 1,
        -(e.clientY / window.innerHeight) * 2 + 1,
      );
      void downX;
      void downY;
      tapCb(ndc);
    }
    canvas.releasePointerCapture(e.pointerId);
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    state.tRadius = clamp(state.tRadius + e.deltaY * 0.012, 18, 52);
    idle = 0;
  };

  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  const pos = new THREE.Vector3();

  return {
    camera,
    update(dt, time) {
      idle += dt;
      const drift = Math.sin(time * 0.07) * 0.05 + Math.sin(time * 0.03 + 1.3) * 0.03;
      const targetAz = state.tAzimuth + (dragging ? 0 : drift);
      const k = 1 - Math.pow(0.0015, dt);
      state.azimuth += (targetAz - state.azimuth) * k;
      state.polar += (state.tPolar - state.polar) * k;
      state.radius += (state.tRadius - state.radius) * k;

      const sp = Math.sin(state.polar);
      pos.set(
        target.x + state.radius * sp * Math.sin(state.azimuth),
        target.y + state.radius * Math.cos(state.polar),
        target.z + state.radius * sp * Math.cos(state.azimuth),
      );
      camera.position.copy(pos);
      camera.lookAt(target.x, target.y + Math.sin(time * 0.11) * 0.25, target.z);
    },
    reset() {
      state.tAzimuth = 0.04;
      state.tPolar = 1.44;
      state.tRadius = 36;
    },
    onTap(cb) {
      tapCb = cb;
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
}
