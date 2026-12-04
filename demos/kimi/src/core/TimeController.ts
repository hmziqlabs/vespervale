import { daylightAt } from '../scene/atmosphere';
import { clamp, lerp, wrapHour } from '../scene/math';
import type { DayMode } from '../scene/types';

const TRANSITION_SECONDS = 3.2;
const AUTO_CYCLE_SECONDS = 360;

export class TimeController {
  current = 17.6667;
  mode: DayMode = 'day';
  private from = this.current;
  private target = this.current;
  private transitionElapsed = 0;
  private transitioning = false;
  private auto = false;

  update(delta: number): void {
    if (this.auto) {
      this.current = wrapHour(this.current + (delta * 24) / AUTO_CYCLE_SECONDS);
      return;
    }
    if (!this.transitioning) return;
    this.transitionElapsed = Math.min(TRANSITION_SECONDS, this.transitionElapsed + delta);
    const linear = this.transitionElapsed / TRANSITION_SECONDS;
    const eased = linear * linear * (3 - 2 * linear);
    this.current = wrapHour(lerp(this.from, this.target, eased));
    if (linear >= 1) this.transitioning = false;
  }

  setTime(hour: number): void {
    this.current = wrapHour(hour);
    this.from = this.current;
    this.target = this.current;
    this.transitioning = false;
    this.auto = false;
    this.mode = daylightAt(this.current) > 0.5 ? 'day' : 'night';
  }

  setMode(mode: DayMode): void {
    if (mode === 'auto') {
      this.auto = true;
      this.transitioning = false;
      this.mode = 'auto';
      return;
    }
    this.auto = false;
    this.mode = mode;
    const destination = mode === 'day' ? 10.5 : 22.35;
    let difference = wrapHour(destination - this.current);
    if (difference > 12) difference -= 24;
    this.from = this.current;
    this.target = this.current + difference;
    this.transitionElapsed = 0;
    this.transitioning = true;
  }

  toggle(): void {
    this.setMode(daylightAt(this.current) > 0.5 ? 'night' : 'day');
  }

  scrub(delta: number): void {
    this.setTime(this.current + clamp(delta, -6, 6));
  }
}
