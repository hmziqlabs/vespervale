import { Ambience } from '../audio/ambience';
import { formatTime } from '../core/celestial';
import type { Experience } from '../core/experience';
import type { QualityMode, UiState } from '../core/types';

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

const CAP = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error('Missing element #' + id);
  return element as T;
}

export class Hud {
  private readonly exp: Experience;
  private readonly veil = byId('veil');
  private readonly enterBtn = byId<HTMLButtonElement>('enter');
  private readonly clockTime = byId('clockTime');
  private readonly clockPhase = byId('clockPhase');
  private readonly scrub = byId('scrub');
  private readonly scrubFill = byId('scrubFill');
  private readonly scrubThumb = byId('scrubThumb');
  private readonly dial = byId('dial');
  private readonly dialProgress = byId('dialProgress');
  private readonly dialOrb = byId('dialOrb');
  private readonly dayBtn = byId<HTMLButtonElement>('dayBtn');
  private readonly nightBtn = byId<HTMLButtonElement>('nightBtn');
  private readonly autoBtn = byId<HTMLButtonElement>('autoBtn');
  private readonly qualityBtn = byId<HTMLButtonElement>('qualityBtn');
  private readonly qualityValue = byId('qualityValue');
  private readonly soundBtn = byId<HTMLButtonElement>('soundBtn');
  private readonly soundValue = byId('soundValue');
  private readonly tuckBtn = byId<HTMLButtonElement>('tuckBtn');
  private readonly uiReveal = byId<HTMLButtonElement>('uiReveal');
  private readonly photoHint = byId('photoHint');
  private readonly treeLabel = byId('treeLabel');
  private readonly announcer = byId('announcer');

  private readonly audio = new Ambience();
  private entered = false;
  private photo = false;
  private uiHidden = false;
  private treeLabelSeen = false;
  private idleTimer = 0;
  private photoHintTimer = 0;
  private lastAudioTime = performance.now();
  private lastSecond = -1;
  private soundOn = false;
  private drag: 'scrub' | 'dial' | null = null;

  constructor(exp: Experience) {
    this.exp = exp;
    this.bind();
    exp.subscribe((state) => this.sync(state));
    this.armIdle();
  }

  private bind(): void {
    this.enterBtn.addEventListener('click', () => this.enter());
    this.dayBtn.addEventListener('click', () => {
      this.exp.setMode('day', true);
      this.announcer.textContent = 'Moving toward day.';
    });
    this.nightBtn.addEventListener('click', () => {
      this.exp.setMode('night', true);
      this.announcer.textContent = 'Moving toward night.';
    });
    this.autoBtn.addEventListener('click', () => {
      const state = this.exp.getUiState();
      this.exp.setAuto(!state.autoCycle);
      this.announcer.textContent = state.autoCycle ? 'Ambient cycle paused.' : 'Ambient cycle begun.';
    });
    this.qualityBtn.addEventListener('click', () => {
      const order: QualityMode[] = ['auto', 'high', 'low'];
      const current = this.exp.getUiState().quality;
      const next = order[(order.indexOf(current) + 1) % order.length];
      this.exp.setQuality(next);
      this.announcer.textContent = 'Rendering quality set to ' + next + '.';
    });
    this.soundBtn.addEventListener('click', () => {
      void this.toggleSound();
    });
    this.tuckBtn.addEventListener('click', () => this.setTucked(true));
    this.uiReveal.addEventListener('click', () => this.setTucked(false));

    this.scrub.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      this.drag = 'scrub';
      this.scrub.setPointerCapture(event.pointerId);
      this.applyScrub(event.clientX);
      event.preventDefault();
    });
    this.scrub.addEventListener('pointermove', (event) => {
      if (this.drag !== 'scrub') return;
      this.applyScrub(event.clientX);
    });
    const endScrub = (event: PointerEvent): void => {
      if (this.drag !== 'scrub') return;
      this.drag = null;
      try {
        this.scrub.releasePointerCapture(event.pointerId);
      } catch {
        /* pointer capture already released */
      }
    };
    this.scrub.addEventListener('pointerup', endScrub);
    this.scrub.addEventListener('pointercancel', endScrub);

    this.dial.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      this.drag = 'dial';
      this.dial.setPointerCapture(event.pointerId);
      this.applyDial(event.clientY);
      event.preventDefault();
    });
    this.dial.addEventListener('pointermove', (event) => {
      if (this.drag !== 'dial') return;
      this.applyDial(event.clientY);
    });
    const endDial = (event: PointerEvent): void => {
      if (this.drag !== 'dial') return;
      this.drag = null;
      try {
        this.dial.releasePointerCapture(event.pointerId);
      } catch {
        /* pointer capture already released */
      }
    };
    this.dial.addEventListener('pointerup', endDial);
    this.dial.addEventListener('pointercancel', endDial);

    window.addEventListener('keydown', this.onKeyDown);
    const wake = (): void => this.wake();
    window.addEventListener('pointermove', wake, { passive: true });
    window.addEventListener('pointerdown', wake, { passive: true });
    window.addEventListener('wheel', wake, { passive: true });
    window.addEventListener('touchstart', wake, { passive: true });
    window.addEventListener('keydown', wake, { passive: true });
  }

  private enter(): void {
    if (this.entered) return;
    this.entered = true;
    document.body.classList.remove('is-veiled');
    document.body.classList.add('is-entered');
    this.veil.classList.add('is-leaving');
    this.veil.setAttribute('aria-hidden', 'true');
    window.setTimeout(() => {
      this.veil.style.visibility = 'hidden';
    }, 1400);
    this.exp.enter();
    const canvas = document.getElementById('valley');
    canvas?.focus({ preventScroll: true });
    this.announcer.textContent = 'You are in Vespervale. Space changes the hour between day and night.';
    this.wake();
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    const target = event.target as HTMLElement | null;
    const interactive = !!target?.closest('button, input, textarea, select, a, [contenteditable="true"]');
    const key = event.key;

    if (key === 'Enter' && !this.entered) {
      event.preventDefault();
      this.enter();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    if (key === 'm' || key === 'M') {
      event.preventDefault();
      void this.toggleSound();
      return;
    }
    if (!this.entered) return;

    if (key === 'h' || key === 'H') {
      event.preventDefault();
      this.setPhoto(!this.photo);
      return;
    }
    if (key === 'Escape' && this.photo) {
      event.preventDefault();
      this.setPhoto(false);
      return;
    }
    if (interactive) return;

    if (key === ' ' || key === 'Spacebar') {
      event.preventDefault();
      this.exp.toggleDayNight();
      this.announcer.textContent = 'Changing the light.';
      return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      event.preventDefault();
      const state = this.exp.getUiState();
      const step = event.shiftKey ? 1 : 0.25;
      const next = state.time + (key === 'ArrowRight' ? step : -step);
      this.exp.setTime(next);
      this.announcer.textContent = formatTime(next) + ', ' + this.exp.getUiState().phase.toLowerCase() + '.';
      return;
    }
    if (key === 'r' || key === 'R') {
      event.preventDefault();
      this.exp.resetCamera();
      this.announcer.textContent = 'Returning to the hero view.';
    }
  };

  private applyScrub(clientX: number): void {
    const rect = this.scrub.getBoundingClientRect();
    const ratio = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    this.exp.setTime(ratio * 24);
  }

  private applyDial(clientY: number): void {
    const track = byId('dialTrack');
    const rect = track.getBoundingClientRect();
    const ratio = clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    this.exp.setTime(ratio * 24);
  }

  private sync(state: UiState): void {
    const minutes = Math.floor((((state.time % 24) + 24) % 24) * 60);
    if (minutes !== this.lastSecond) {
      this.lastSecond = minutes;
      this.clockTime.textContent = formatTime(state.time);
      this.clockPhase.textContent = state.phase + (state.autoCycle ? ' · auto' : '');
    }

    const pct = clamp(state.time / 24, 0, 1) * 100;
    this.scrubFill.style.width = pct + '%';
    this.scrubThumb.style.left = pct + '%';
    this.dialProgress.style.height = pct + '%';
    this.dialOrb.style.top = pct + '%';
    this.scrub.setAttribute('aria-valuenow', state.time.toFixed(2));
    this.scrub.setAttribute('aria-valuetext', formatTime(state.time) + ', ' + state.phase.toLowerCase());
    this.scrub.setAttribute('aria-disabled', state.entered ? 'false' : 'true');

    const isDay = state.time >= 5.4 && state.time < 19.7;
    this.dayBtn.classList.toggle('is-active', isDay);
    this.nightBtn.classList.toggle('is-active', !isDay);
    this.dayBtn.setAttribute('aria-pressed', String(isDay));
    this.nightBtn.setAttribute('aria-pressed', String(!isDay));

    this.autoBtn.setAttribute('aria-pressed', String(state.autoCycle));
    if (this.qualityValue.textContent !== CAP(state.quality)) {
      this.qualityValue.textContent = CAP(state.quality);
    }
    this.soundBtn.setAttribute('aria-pressed', String(this.soundOn));

    if (state.treeHover && state.treeScreen.visible && !this.treeLabelSeen) {
      this.treeLabelSeen = true;
      const x = clamp(state.treeScreen.x, 90, window.innerWidth - 90);
      const y = clamp(state.treeScreen.y, 100, window.innerHeight - 150);
      this.treeLabel.style.left = x + 'px';
      this.treeLabel.style.top = y + 'px';
      this.treeLabel.classList.add('is-visible');
      window.setTimeout(() => {
        this.treeLabel.classList.remove('is-visible');
      }, 4200);
    }

    if (this.soundOn) {
      const now = performance.now();
      const dt = Math.min(0.2, (now - this.lastAudioTime) / 1000);
      this.lastAudioTime = now;
      this.audio.update(dt, state.time);
    }
  }

  private wake(): void {
    if (!this.entered || this.photo || this.uiHidden) return;
    document.body.classList.remove('is-idle');
    this.armIdle();
  }

  private armIdle(): void {
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.entered || this.photo || this.uiHidden) return;
      document.body.classList.add('is-idle');
    }, 7000);
  }

  private setPhoto(on: boolean): void {
    this.photo = on;
    document.body.classList.toggle('is-photo', on);
    window.clearTimeout(this.photoHintTimer);
    this.photoHint.classList.remove('is-faded');
    if (on) {
      this.photoHintTimer = window.setTimeout(() => {
        this.photoHint.classList.add('is-faded');
      }, 4200);
      document.body.classList.remove('is-idle');
    } else {
      this.photoHint.classList.remove('is-faded');
      this.wake();
    }
  }

  private setTucked(tucked: boolean): void {
    document.body.classList.toggle('is-tucked', tucked);
    this.tuckBtn.setAttribute('aria-expanded', String(!tucked));
    if (!tucked) this.wake();
  }

  setUiVisible(visible: boolean): void {
    this.uiHidden = !visible;
    document.body.classList.toggle('is-ui-hidden', !visible);
    if (visible) this.wake();
  }

  private async toggleSound(): Promise<void> {
    const on = await this.audio.toggle();
    this.soundOn = on;
    this.soundValue.textContent = on ? 'On' : 'Off';
    this.soundBtn.setAttribute('aria-pressed', String(on));
    if (this.audio.failed) {
      this.soundValue.textContent = 'Unavailable';
      this.announcer.textContent = 'Ambient sound is unavailable in this browser.';
    } else {
      this.announcer.textContent = on ? 'Ambient sound on.' : 'Ambient sound muted.';
    }
    this.lastAudioTime = performance.now();
  }
}
