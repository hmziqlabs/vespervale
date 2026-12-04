import type { WebGLRenderer } from 'three';
import type { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import type { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export type QualityMode = 'auto' | 'high' | 'low';

export interface QualityTargets {
  renderer: WebGLRenderer;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  setGrassCount: (count: number) => void;
  setFireflyCount: (count: number) => void;
  width: () => number;
  height: () => number;
  onApplied?: () => void;
}

interface Level {
  name: string;
  dprCap: number;
  bloom: number;
  threshold: number;
  grass: number;
  fireflies: number;
}

const LEVELS: Level[] = [
  { name: 'high', dprCap: 1.5, bloom: 0.36, threshold: 0.84, grass: 2700, fireflies: 280 },
  { name: 'balanced', dprCap: 1.25, bloom: 0.28, threshold: 0.92, grass: 1800, fireflies: 180 },
  { name: 'low', dprCap: 1.0, bloom: 0.2, threshold: 1.0, grass: 1050, fireflies: 100 }
];

export class QualityManager {
  mode: QualityMode = 'auto';
  level = 0;
  private lowFor = 0;
  private highFor = 0;
  private readonly targets: QualityTargets;
  private appliedLevel = -1;
  private appliedMode: QualityMode | null = null;

  constructor(targets: QualityTargets) {
    this.targets = targets;
  }

  setMode(mode: QualityMode): void {
    this.mode = mode;
    this.lowFor = 0;
    this.highFor = 0;
    if (mode === 'high') this.level = 0;
    if (mode === 'low') this.level = LEVELS.length - 1;
    this.apply(true);
  }

  consider(dt: number, fps: number): void {
    if (this.mode !== 'auto') return;
    if (fps < 42) {
      this.lowFor += dt;
      this.highFor = 0;
    } else if (fps > 56) {
      this.highFor += dt;
      this.lowFor = Math.max(0, this.lowFor - dt * 0.5);
    } else {
      this.lowFor = Math.max(0, this.lowFor - dt * 0.25);
      this.highFor = 0;
    }

    if (this.lowFor > 3.2 && this.level < LEVELS.length - 1) {
      this.level++;
      this.lowFor = 0;
      this.apply(false);
    }
  }

  apply(force = false): void {
    if (!force && this.appliedLevel === this.level && this.appliedMode === this.mode) return;
    this.appliedLevel = this.level;
    this.appliedMode = this.mode;
    const level = LEVELS[this.level];
    const base = Math.min(window.devicePixelRatio || 1, level.dprCap);
    const dpr = Math.max(1, base);
    const { renderer, composer, bloom } = this.targets;
    renderer.setPixelRatio(dpr);
    composer.setPixelRatio(dpr);
    composer.setSize(this.targets.width(), this.targets.height());
    bloom.strength = level.bloom;
    bloom.threshold = level.threshold;
    this.targets.setGrassCount(level.grass);
    this.targets.setFireflyCount(level.fireflies);
    this.targets.onApplied?.();
  }

  get description(): string {
    return 'Quality ' + this.mode;
  }
}
