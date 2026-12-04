export type QualityMode = 'auto' | 'high' | 'low';
export type QualityLevel = 'high' | 'low';

export interface QualityProfile {
  readonly shadow: number;
  readonly bloom: number;
  readonly density: number;
  readonly dprCap: number;
}

export const PROFILES: Record<QualityLevel, QualityProfile> = {
  high: { shadow: 2048, bloom: 0.3, density: 1, dprCap: 2 },
  low: { shadow: 1024, bloom: 0.18, density: 0.5, dprCap: 1.25 },
};

/**
 * Auto steps down when the average frame runs slower than ~30 fps for 2.5 s,
 * and steps back up after 8 s of smooth 60 fps. Explicit modes lock the level.
 */
export class QualityController {
  mode: QualityMode = 'auto';
  level: QualityLevel = 'high';
  private ema = 1 / 60;
  private slowFor = 0;
  private fastFor = 0;

  setMode(mode: QualityMode): void {
    this.mode = mode;
    this.slowFor = 0;
    this.fastFor = 0;
    if (mode !== 'auto') this.level = mode;
  }

  /** Returns true when the effective level changed. */
  observe(dt: number): boolean {
    if (this.mode !== 'auto') return false;
    this.ema += (dt - this.ema) * 0.04;
    const before = this.level;
    if (this.level === 'high') {
      this.slowFor = this.ema > 0.033 ? this.slowFor + dt : 0;
      if (this.slowFor > 2.5) {
        this.level = 'low';
        this.slowFor = 0;
      }
    } else {
      this.fastFor = this.ema < 0.0165 ? this.fastFor + dt : 0;
      if (this.fastFor > 8) {
        this.level = 'high';
        this.fastFor = 0;
      }
    }
    return before !== this.level;
  }

  get profile(): QualityProfile {
    return PROFILES[this.level];
  }
}
