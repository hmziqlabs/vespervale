import './styles/main.css';
import { Valley } from './scene/Valley';
import { Interface } from './ui/Interface';
import { Ambience } from './core/Ambience';
import type { DayMode, Quality } from './scene/types';

interface VespervaleState {
  time: number;
  mode: string;
  quality: string;
  fps: number;
  drawCalls: number;
  triangles: number;
  ready: boolean;
}

interface VespervaleAPI {
  ready: Promise<void>;
  setTime: (hours: number) => void;
  setMode: (mode: DayMode) => void;
  setQuality: (quality: Quality) => void;
  setUI: (visible: boolean) => void;
  resetCamera: () => void;
  getState: () => VespervaleState;
}

declare global {
  interface Window { __VESPERVALE__: VespervaleAPI; }
}

let resolveReady!: () => void;
const ready = new Promise<void>((resolve) => { resolveReady = resolve; });
let valley: Valley;
let ui: Interface;
let isReady = false;
const ambience = new Ambience();

window.__VESPERVALE__ = {
  ready,
  setTime: (hours) => valley.setTime(hours),
  setMode: (mode) => valley.setMode(mode),
  setQuality: (quality) => valley.setQuality(quality),
  setUI: (visible) => ui.setVisible(visible),
  resetCamera: () => valley.resetCamera(),
  getState: () => valley?.getState() ?? { time: 17.6667, mode: 'day', quality: 'auto', fps: 0, drawCalls: 0, triangles: 0, ready: false },
};

const canvas = document.querySelector<HTMLCanvasElement>('#world');
const container = document.querySelector<HTMLElement>('#interface');
if (!canvas || !container) throw new Error('Vespervale mount elements are missing');

valley = new Valley(canvas, {
  onReady: () => { isReady = true; resolveReady(); },
  onTick: (time, mode) => ui?.update(time, mode),
  onTreeHover: (x, y) => ui?.showTreeLabel(x, y),
  onTreeActivated: () => ui?.showResponse(),
  onActivity: () => undefined,
});

ui = new Interface(container, {
  onEnter: () => valley.startIntro(),
  onTime: (hour) => valley.setTime(hour),
  onMode: (mode) => valley.setMode(mode),
  onQuality: (quality) => valley.setQuality(quality),
  onSound: () => ambience.toggle(),
  onReset: () => valley.resetCamera(),
  onActivity: () => valley.noteInteraction(),
});
ui.update(valley.time.current, valley.time.mode);

window.addEventListener('keydown', (event) => {
  const target = event.target as HTMLElement | null;
  const isFormControl = Boolean(target?.closest('input, select, textarea, button'));
  if (event.key === 'Enter' && !ui.entered) {
    event.preventDefault();
    ui.enter(() => valley.startIntro());
    return;
  }
  if (event.code === 'Space' && !isFormControl) {
    event.preventDefault();
    valley.time.toggle();
  } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && !isFormControl) {
    event.preventDefault();
    valley.time.scrub(event.key === 'ArrowLeft' ? -0.25 : 0.25);
  } else if (event.key.toLowerCase() === 'r' && !isFormControl) {
    valley.resetCamera();
  } else if (event.key.toLowerCase() === 'h' && !target?.closest('input, select, textarea')) {
    ui.setVisible(!ui.visible);
  } else if (event.key.toLowerCase() === 'm' && !isFormControl) {
    void ambience.toggle().then((enabled) => ui.setSound(enabled));
  }
});

window.addEventListener('pagehide', () => ambience.dispose(), { once: true });

void ready.then(() => {
  document.body.dataset.ready = String(isReady);
});
