import './styles/main.css';
import { Valley, ModeName, QualitySetting } from './scene/valley';
import { Ambience } from './ui/audio';
import { createUI } from './ui/ui';

/**
 * Deterministic QA surface. Documented in README.md.
 * Available as soon as the module loads; `ready` resolves after the first rendered frame.
 */
interface VespervaleAPI {
  ready: Promise<void>;
  setTime(hours: number): void;
  setMode(mode: ModeName): void;
  setQuality(q: QualitySetting): void;
  setUI(visible: boolean): void;
  resetCamera(): void;
  getState(): { time: number; mode: string; quality: string; fps: number; drawCalls: number; triangles: number; ready: boolean };
}
declare global {
  interface Window {
    __VESPERVALE__: VespervaleAPI;
  }
}

function boot(): void {
  const canvas = document.getElementById('stage') as HTMLCanvasElement;
  let valley: Valley;
  try {
    valley = new Valley(canvas);
  } catch (err) {
    console.error(err);
    document.getElementById('veil-load')!.textContent = 'WebGL2 is required to enter the valley.';
    return;
  }
  const audio = new Ambience();
  const ui = createUI(valley, audio);

  const ready = valley.start().then(() => {
    ui.setReady();
  });
  window.__VESPERVALE__ = {
    ready,
    setTime: (h) => valley.setTime(h),
    setMode: (m) => valley.setMode(m),
    setQuality: (q) => {
      valley.setQuality(q);
      document.querySelectorAll<HTMLButtonElement>('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.q === q)));
    },
    setUI: (v) => ui.setVisible(v),
    resetCamera: () => valley.rig.resetCamera(true),
    getState: () => valley.getState(),
  };
}

boot();
