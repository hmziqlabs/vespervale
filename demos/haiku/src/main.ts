import './styles/main.css';
import '@fontsource/instrument-serif/400.css';
import '@fontsource/instrument-serif/400-italic.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import { createWorld, DAY_HOUR, NIGHT_HOUR, type World } from './scene/world';
import { mountVeil } from './ui/veil';
import { mountControls } from './ui/controls';
import { mountHud } from './ui/hud';
import { createAmbience } from './audio/ambience';

export interface VespervaleApi {
  readonly ready: Promise<void>;
  setTime(hours: number): void;
  setMode(mode: 'day' | 'night' | 'auto'): void;
  setQuality(q: 'auto' | 'high' | 'low'): void;
  setUI(visible: boolean): void;
  resetCamera(): void;
  getState(): {
    time: number; mode: string; quality: string; effectiveQuality: string;
    fps: number; drawCalls: number; triangles: number; ready: boolean;
    nightAmount: number; autoCycle: boolean; entered: boolean; contextLost: boolean;
    cpuJsMs: number; cpuRenderMs: number;
  };
}

declare global {
  interface Window {
    __VESPERVALE__?: VespervaleApi;
  }
}

function hasWebGL2(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!c.getContext('webgl2');
  } catch {
    return false;
  }
}

function boot(): void {
  const canvas = document.getElementById('stage') as HTMLCanvasElement | null;
  const root = document.body;
  if (!canvas) return;
  if (!hasWebGL2()) {
    const err = document.getElementById('error');
    if (err) {
      err.hidden = false;
      err.textContent = 'VESPERVALE needs a browser with WebGL 2 turned on.';
    }
    return;
  }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = window.matchMedia('(max-width: 720px)').matches || /Mobi|Android|iPhone/i.test(navigator.userAgent);
  const world: World = createWorld(canvas, reduced, mobile);
  const veilEl = document.getElementById('veil');
  const anchor = world.treeAnchor;

  const ambience = createAmbience();
  let soundOn = false;
  const toggleSound = (): void => {
    soundOn = !soundOn;
    ambience.setOn(soundOn);
    controls.setSoundState(soundOn);
    controls.sync();
  };

  const controls = mountControls(root, world, {
    onSound: toggleSound,
    onPhoto: () => {
      hud.togglePhoto();
    },
  });
  const hud = mountHud(root, world, anchor);
  const veil = veilEl ? mountVeil(veilEl, () => enter()) : null;

  const enter = (): void => {
    if (world.state.entered) return;
    world.enter();
    veil?.hide();
    root.dataset.entered = 'true';
    hud.touch();
  };

  // Pointer: parallax, hover on the tree, click for the burst.
  const ndc = (e: PointerEvent | MouseEvent): { nx: number; ny: number } => {
    const r = canvas.getBoundingClientRect();
    return { nx: ((e.clientX - r.left) / r.width) * 2 - 1, ny: -((e.clientY - r.top) / r.height) * 2 + 1 };
  };
  let downAt: { x: number; y: number } | null = null;
  canvas.addEventListener('pointermove', (e) => {
    const { nx, ny } = ndc(e);
    world.rig.setPointer(nx, ny);
    const hit = world.hitTree(nx, ny);
    canvas.style.cursor = hit ? 'pointer' : '';
    hud.setHover(hit);
    hud.touch();
  });
  canvas.addEventListener('pointerdown', (e) => {
    downAt = { x: e.clientX, y: e.clientY };
    hud.touch();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 6) return;
    const { nx, ny } = ndc(e);
    if (world.hitTree(nx, ny) && world.clickTree()) {
      ambience.chirp();
    }
  });

  // Keyboard. Native controls keep their own keys.
  window.addEventListener('keydown', (e) => {
    hud.touch();
    if (!world.state.entered) {
      if (e.key === 'Enter') {
        e.preventDefault();
        enter();
      }
      return;
    }
    const target = e.target as HTMLElement | null;
    const native = !!target && /^(INPUT|BUTTON|SELECT|TEXTAREA|A)$/.test(target.tagName);
    if (e.code === 'Space' && !native) {
      e.preventDefault();
      world.toggleTo(world.state.nightAmount < 0.5 ? 'night' : 'day');
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !native) {
      e.preventDefault();
      world.scrubTo(world.state.time + (e.key === 'ArrowRight' ? 0.25 : -0.25));
    } else if ((e.key === 'r' || e.key === 'R') && !native) {
      world.resetCamera();
    } else if ((e.key === 'h' || e.key === 'H') && !native) {
      hud.togglePhoto();
    } else if ((e.key === 'm' || e.key === 'M') && !native) {
      toggleSound();
    }
  });
  window.addEventListener('pointerdown', () => hud.touch());

  document.addEventListener('visibilitychange', () => {
    world.setRunning(!document.hidden);
  });

  world.onFrame((elapsed) => {
    hud.tick(elapsed);
    ambience.setNight(world.state.nightAmount);
  });
  let lastSync = 0;
  const syncLoop = (now: number): void => {
    if (now - lastSync > 110) {
      lastSync = now;
      controls.sync();
    }
    requestAnimationFrame(syncLoop);
  };
  requestAnimationFrame(syncLoop);

  void world.ready.then(() => {
    root.dataset.ready = 'true';
  });

  window.__VESPERVALE__ = {
    ready: world.ready,
    setTime(hours) {
      world.jumpTo(hours, 'manual');
    },
    setMode(mode) {
      if (mode === 'auto') {
        world.setAuto(true);
      } else {
        world.jumpTo(mode === 'day' ? DAY_HOUR : NIGHT_HOUR, mode);
      }
    },
    setQuality(q) {
      world.setQuality(q);
    },
    setUI(visible) {
      root.classList.toggle('ui-hidden', !visible);
      hud.setPhoto(!visible);
    },
    resetCamera() {
      world.rig.reset(false);
    },
    getState() {
      const s = world.state;
      return {
        time: s.time,
        mode: s.mode,
        quality: s.quality,
        effectiveQuality: s.effectiveQuality,
        fps: Math.round(s.fps * 10) / 10,
        drawCalls: s.drawCalls,
        triangles: s.triangles,
        ready: s.ready,
        nightAmount: s.nightAmount,
        autoCycle: s.autoCycle,
        entered: s.entered,
        contextLost: s.contextLost,
        cpuJsMs: Math.round(s.cpuJsMs * 10) / 10,
        cpuRenderMs: Math.round(s.cpuRenderMs * 10) / 10,
      };
    },
  };
}

boot();
