import './styles/main.css';
import { Experience } from './core/experience';
import { Hud } from './ui/hud';

const canvas = document.getElementById('valley') as HTMLCanvasElement | null;
if (!canvas) throw new Error('Canvas #valley not found');

const experience = new Experience(canvas);
const hud = new Hud(experience);
experience.start();

const api = {
  ready: experience.ready,
  setTime: (hours: number): void => experience.setTime(hours),
  setMode: (mode: 'day' | 'night' | 'auto'): void => experience.setMode(mode, false),
  setQuality: (quality: 'auto' | 'high' | 'low'): void => experience.setQuality(quality),
  setUI: (visible: boolean): void => hud.setUiVisible(visible),
  resetCamera: (): void => experience.resetCamera(),
  getState: (): ReturnType<Experience['getState']> => experience.getState()
};

window.__VESPERVALE__ = api;

window.addEventListener('beforeunload', () => {
  // the browser reclaims WebGL resources; this keeps intent explicit
  experience.renderer.dispose();
});

void experience.ready.then(() => {
  document.body.classList.add('is-ready');
});
