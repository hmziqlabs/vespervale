/// <reference types="vite/client" />

interface VesperState {
  time: number;
  mode: string;
  quality: string;
  fps: number;
  drawCalls: number;
  triangles: number;
  ready: boolean;
}

interface VesperAPI {
  ready: Promise<void>;
  setTime(hours: number): void;
  setMode(mode: 'day' | 'night' | 'auto'): void;
  setQuality(q: 'auto' | 'high' | 'low'): void;
  setUI(visible: boolean): void;
  resetCamera(): void;
  getState(): VesperState;
}

interface Window {
  __VESPERVALE__: VesperAPI;
}
