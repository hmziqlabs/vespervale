import { EnvState } from '../scene/environment';
import { Valley } from '../scene/valley';
import { Ambience } from './audio';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

function fmtClock(h: number): string {
  const total = Math.round(h * 60) % 1440;
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function phaseName(h: number): string {
  if (h >= 21 || h < 4.5) return 'Night';
  if (h < 5.8) return 'First light';
  if (h < 7.6) return 'Dawn';
  if (h < 10) return 'Morning';
  if (h < 14.5) return 'Midday';
  if (h < 16.5) return 'Afternoon';
  if (h < 18.2) return 'Golden hour';
  if (h < 19.4) return 'Dusk';
  return 'Twilight';
}

export interface UIHandle {
  setVisible(v: boolean): void;
  readonly visible: boolean;
  enter(): void;
  setReady(): void;
  readonly entered: boolean;
}

export function createUI(valley: Valley, audio: Ambience): UIHandle {
  const body = document.body;
  const scrub = $<HTMLInputElement>('scrub');
  const clock = $('clock');
  const phase = $('phase');
  const statusClock = $('status-clock');
  const dn = $('daynight');
  const dnText = $('dn-text');
  const auto = $('auto');
  const sound = $('sound');
  const rail = $('rail');
  const tuck = $('tuck');
  const dialTrack = $('dial-track');
  const dialHandle = $('dial-handle');
  const hint = $('hint');
  const treeLabel = $('tree-label');
  const photoHint = $('photo-hint');
  const veil = $('veil');
  const enterBtn = $<HTMLButtonElement>('enter');

  let entered = false;
  let uiVisible = true;
  let scrubbing = false;
  let idleTimer = 0;
  let labelShown = false;
  let photoTimer = 0;

  // ---------------------------------------------------------------- veil
  const enter = (): void => {
    if (entered) return;
    entered = true;
    body.dataset.ui = 'hud';
    valley.rig.enter();
    wake();
    veil.setAttribute('aria-hidden', 'true');
    window.setTimeout(() => (veil.style.display = 'none'), 2600);
    (document.activeElement as HTMLElement | null)?.blur?.();
  };
  enterBtn.addEventListener('click', enter);
  enterBtn.disabled = true;

  // ---------------------------------------------------------------- idle fade
  const wake = (): void => {
    body.dataset.idle = '0';
    window.clearTimeout(idleTimer);
    idleTimer = window.setTimeout(() => {
      if (entered && !scrubbing && !rail.matches(':hover, :focus-within')) body.dataset.idle = '1';
    }, 7000);
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, wake, { passive: true });

  // ---------------------------------------------------------------- time controls
  scrub.addEventListener('input', () => {
    scrubbing = true;
    valley.scrub(parseFloat(scrub.value));
  });
  const endScrub = (): void => {
    scrubbing = false;
  };
  scrub.addEventListener('change', endScrub);
  scrub.addEventListener('pointerup', endScrub);
  scrub.addEventListener('blur', endScrub);

  dn.addEventListener('click', () => valley.toggleDayNight());
  auto.addEventListener('click', () => {
    valley.setAutoCycle(!valley.autoCycle);
  });

  // dial: drag the handle (or tap the track) to scrub
  const dialSet = (clientY: number): void => {
    const r = dialTrack.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
    valley.scrub(p * 24);
  };
  let dialDrag = false;
  dialTrack.addEventListener('pointerdown', (e) => {
    dialDrag = true;
    scrubbing = true;
    dialTrack.setPointerCapture(e.pointerId);
    dialSet(e.clientY);
  });
  dialTrack.addEventListener('pointermove', (e) => {
    if (dialDrag) dialSet(e.clientY);
  });
  const dialEnd = (): void => {
    dialDrag = false;
    scrubbing = false;
  };
  dialTrack.addEventListener('pointerup', dialEnd);
  dialTrack.addEventListener('pointercancel', dialEnd);
  dialHandle.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      valley.scrub(valley.hour + (e.key === 'ArrowDown' ? 0.25 : -0.25));
    }
  });

  // quality
  const segs = Array.from(document.querySelectorAll<HTMLButtonElement>('.seg button'));
  for (const b of segs) {
    b.addEventListener('click', () => {
      valley.setQuality(b.dataset.q as 'auto' | 'high' | 'low');
      syncQuality();
    });
  }
  const syncQuality = (): void => {
    for (const b of segs) b.setAttribute('aria-pressed', String(b.dataset.q === valley.qualitySetting));
  };

  // sound
  const syncSound = (): void => {
    sound.setAttribute('aria-pressed', String(audio.enabled));
    sound.textContent = audio.enabled ? 'Sound on' : 'Sound off';
  };
  const toggleSound = async (): Promise<void> => {
    try {
      await audio.setEnabled(!audio.enabled);
    } catch {
      /* autoplay policy or no WebAudio: stay muted */
    }
    syncSound();
  };
  sound.addEventListener('click', () => void toggleSound());

  // tuck (phone bottom sheet)
  tuck.addEventListener('click', () => {
    const t = !rail.classList.contains('tucked');
    rail.classList.toggle('tucked', t);
    tuck.setAttribute('aria-expanded', String(!t));
    tuck.setAttribute('aria-label', t ? 'Show controls' : 'Tuck away controls');
  });

  // ---------------------------------------------------------------- photo mode
  const setVisible = (v: boolean): void => {
    if (!entered && !v) return;
    uiVisible = v;
    body.dataset.ui = v ? (entered ? 'hud' : 'veil') : 'photo';
    if (!v) {
      photoHint.classList.add('show');
      window.clearTimeout(photoTimer);
      photoTimer = window.setTimeout(() => photoHint.classList.remove('show'), 3200);
    } else {
      photoHint.classList.remove('show');
    }
  };

  // ---------------------------------------------------------------- keyboard
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    const onButton = tag === 'BUTTON' || tag === 'A';
    if (!entered) {
      if (e.key === 'Enter' && enterBtn.disabled === false) {
        e.preventDefault();
        enter();
      }
      return;
    }
    switch (e.key) {
      case ' ':
        if (onButton) return;
        e.preventDefault();
        valley.toggleDayNight();
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        e.preventDefault();
        const step = (e.shiftKey ? 1 : 0.25) * (e.key === 'ArrowRight' ? 1 : -1);
        valley.scrub(valley.hour + step);
        break;
      }
      case 'r':
      case 'R':
        valley.rig.resetCamera(true);
        break;
      case 'h':
      case 'H':
        setVisible(!uiVisible);
        break;
      case 'm':
      case 'M':
        void toggleSound();
        break;
      default:
        break;
    }
  });

  // ---------------------------------------------------------------- tree label (shown once)
  valley.events.onTreeHover = () => {
    if (labelShown || !entered) return;
    labelShown = true;
    treeLabel.classList.add('on');
    window.setTimeout(() => treeLabel.classList.remove('on'), 3400);
  };
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!labelShown || !treeLabel.classList.contains('on')) {
        treeLabel.style.left = `${e.clientX}px`;
        treeLabel.style.top = `${e.clientY}px`;
      }
    },
    { passive: true },
  );
  valley.events.onFlare = () => {
    hint.style.animation = 'none';
    hint.style.opacity = '0';
  };

  // ---------------------------------------------------------------- per-frame sync
  let lastText = '';
  const tick = (): void => {
    requestAnimationFrame(tick);
    const env: EnvState = valley.env;
    const h = valley.hour;
    if (!scrubbing) scrub.value = h.toFixed(2);
    const c = fmtClock(h);
    const p = phaseName(h);
    const key = c + p + valley.mode + valley.autoCycle;
    if (key !== lastText) {
      lastText = key;
      clock.textContent = c;
      statusClock.textContent = c;
      phase.textContent = p;
      scrub.setAttribute('aria-valuetext', `${c}, ${p}`);
      dialHandle.setAttribute('aria-valuenow', h.toFixed(1));
      dialHandle.setAttribute('aria-valuetext', `${c}, ${p}`);
      auto.setAttribute('aria-pressed', String(valley.autoCycle));
    }
    dialHandle.style.top = `${(h / 24) * 100}%`;
    const isDay = env.day > 0.5;
    body.dataset.phase = env.twilight > 0.45 ? 'dusk' : isDay ? 'day' : 'night';
    const next = isDay ? 'Night' : 'Day';
    if (dnText.textContent !== next) {
      dnText.textContent = next;
      dn.setAttribute('aria-label', `Switch to ${next.toLowerCase()}`);
    }
    audio.update(env);
  };
  tick();
  syncQuality();
  syncSound();
  wake();

  return {
    setVisible,
    get visible() {
      return uiVisible;
    },
    enter,
    get entered() {
      return entered;
    },
    setReady() {
      body.dataset.ready = '1';
      enterBtn.disabled = false;
      enterBtn.focus({ preventScroll: true });
    },
  };
}
