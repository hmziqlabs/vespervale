import type { World } from '../scene/world';

export function formatClock(hours: number): string {
  const t = ((hours % 24) + 24) % 24;
  const hh = Math.floor(t);
  const mm = Math.min(59, Math.floor((t - hh) * 60 + 1e-6));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function phaseLabel(hours: number): string {
  const t = ((hours % 24) + 24) % 24;
  if (t < 4.5) return 'Deep night';
  if (t < 5.8) return 'Before dawn';
  if (t < 7.5) return 'Dawn';
  if (t < 11.5) return 'Morning';
  if (t < 13.5) return 'Noon';
  if (t < 16.5) return 'Afternoon';
  if (t < 17.9) return 'Golden hour';
  if (t < 19.2) return 'Dusk';
  if (t < 21) return 'Evening';
  return 'Night';
}

export interface Controls {
  sync(): void;
  setSoundState(on: boolean): void;
}

export interface ControlHandlers {
  onSound(): void;
  onPhoto(): void;
}

/** The bottom rail, the vertical time dial, and every control's ARIA state. */
export function mountControls(root: HTMLElement, world: World, handlers: ControlHandlers): Controls {
  const $ = <T extends HTMLElement>(sel: string): T => {
    const el = root.querySelector<T>(sel);
    if (!el) throw new Error(`Missing element ${sel}`);
    return el;
  };
  const btnDay = $<HTMLButtonElement>('#btn-day');
  const btnNight = $<HTMLButtonElement>('#btn-night');
  const btnAuto = $<HTMLButtonElement>('#btn-auto');
  const btnSound = $<HTMLButtonElement>('#btn-sound');
  const btnReset = $<HTMLButtonElement>('#btn-reset');
  const btnPhoto = $<HTMLButtonElement>('#btn-photo');
  const btnTuck = $<HTMLButtonElement>('#btn-tuck');
  const rail = $<HTMLElement>('#rail');
  const scrub = $<HTMLInputElement>('#scrub');
  const clock = $<HTMLElement>('#clock');
  const phase = $<HTMLElement>('#phase');
  const dial = $<HTMLElement>('#dial');
  const dialTrack = $<HTMLElement>('#dial-track');
  const knob = $<HTMLElement>('#dial-knob');
  const dialLabel = $<HTMLElement>('#dial-label');
  const qualityBtns = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-q]'));

  btnDay.addEventListener('click', () => world.toggleTo('day'));
  btnNight.addEventListener('click', () => world.toggleTo('night'));
  btnAuto.addEventListener('click', () => world.setAuto(!world.state.autoCycle));
  btnSound.addEventListener('click', () => handlers.onSound());
  btnReset.addEventListener('click', () => world.resetCamera());
  btnPhoto.addEventListener('click', () => handlers.onPhoto());
  btnTuck.addEventListener('click', () => {
    const tucked = rail.classList.toggle('is-tucked');
    btnTuck.setAttribute('aria-expanded', String(!tucked));
  });
  for (const b of qualityBtns) {
    b.addEventListener('click', () => world.setQuality(b.dataset.q as 'auto' | 'high' | 'low'));
  }

  scrub.addEventListener('input', () => world.scrubTo(Number(scrub.value)));

  const setFromPointer = (clientY: number): void => {
    const r = dialTrack.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
    world.scrubTo(t * 24);
  };
  let dragging = false;
  dialTrack.addEventListener('pointerdown', (e) => {
    dragging = true;
    dialTrack.setPointerCapture(e.pointerId);
    setFromPointer(e.clientY);
  });
  dialTrack.addEventListener('pointermove', (e) => {
    if (dragging) setFromPointer(e.clientY);
  });
  const endDrag = (): void => {
    dragging = false;
  };
  dialTrack.addEventListener('pointerup', endDrag);
  dialTrack.addEventListener('pointercancel', endDrag);
  dial.addEventListener('keydown', (e) => {
    const t = world.state.time;
    let next: number | null = null;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') next = t + (e.key === 'ArrowUp' ? -0.25 : 0.25);
    else if (e.key === 'PageUp' || e.key === 'PageDown') next = t + (e.key === 'PageUp' ? -1 : 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = 24;
    if (next === null) return;
    e.preventDefault();
    world.scrubTo(((next % 24) + 24) % 24);
  });

  let soundOn = false;
  return {
    setSoundState(on: boolean) {
      soundOn = on;
    },
    sync() {
      const s = world.state;
      const label = formatClock(s.time);
      const ph = phaseLabel(s.time);
      clock.textContent = label;
      phase.textContent = ph;
      if (document.activeElement !== scrub) scrub.value = s.time.toFixed(2);
      scrub.setAttribute('aria-valuetext', `${label}, ${ph}`);
      dial.setAttribute('aria-valuenow', s.time.toFixed(2));
      dial.setAttribute('aria-valuetext', `${label}, ${ph}`);
      knob.style.top = `${(s.time / 24) * 100}%`;
      dialLabel.style.top = knob.style.top;
      dialLabel.textContent = label;
      const night = s.nightAmount >= 0.5;
      btnDay.setAttribute('aria-pressed', String(!night));
      btnNight.setAttribute('aria-pressed', String(night));
      btnAuto.setAttribute('aria-pressed', String(s.autoCycle));
      for (const b of qualityBtns) b.setAttribute('aria-pressed', String(b.dataset.q === s.quality));
      btnSound.setAttribute('aria-pressed', String(soundOn));
      btnSound.textContent = soundOn ? 'Sound on' : 'Sound off';
      btnPhoto.setAttribute('aria-pressed', 'false');
    },
  };
}
