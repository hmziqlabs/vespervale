import type { DayMode, Quality } from '../scene/types';

interface InterfaceCallbacks {
  onEnter: () => void;
  onTime: (hour: number) => void;
  onMode: (mode: DayMode) => void;
  onQuality: (quality: Quality) => void;
  onSound: () => Promise<boolean>;
  onReset: () => void;
  onActivity: () => void;
}

const formatTime = (hour: number): string => {
  const wrapped = ((hour % 24) + 24) % 24;
  const totalMinutes = Math.round(wrapped * 60) % 1440;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

export class Interface {
  entered = false;
  visible = true;
  private readonly veil: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly ranges: HTMLInputElement[];
  private readonly readout: HTMLElement;
  private readonly period: HTMLElement;
  private readonly modeButtons: HTMLButtonElement[];
  private readonly autoButton: HTMLButtonElement;
  private readonly soundButton: HTMLButtonElement;
  private readonly photoHint: HTMLElement;
  private readonly treeLabel: HTMLElement;
  private readonly response: HTMLElement;
  private idleTimer = 0;
  private treeLabelShown = false;
  private responseTimer = 0;

  constructor(container: HTMLElement, callbacks: InterfaceCallbacks) {
    container.innerHTML = `
      <div class="veil" data-veil>
        <div class="veil__top micro"><span>AN INTERACTIVE LANDSCAPE</span><span>45.2° N &nbsp; / &nbsp; THE LOOM</span></div>
        <div class="veil__center">
          <p class="veil__eyebrow micro">AT THE EDGE OF THE OLD FOREST</p>
          <h1>VESPERVALE</h1>
          <p class="veil__tagline">Where the day learns to sleep.</p>
          <button class="enter-button" type="button" data-enter>
            <span>ENTER THE VALLEY</span><span aria-hidden="true">↗</span>
          </button>
        </div>
        <div class="veil__bottom micro"><span>LIGHT, WATER &amp; A LITTLE WILDERNESS</span><span>HEADPHONES OPTIONAL</span></div>
      </div>

      <div class="hud" data-hud>
        <div class="edge-scrim" aria-hidden="true"></div>
        <header class="masthead">
          <button class="wordmark" type="button" data-reset aria-label="Reset to the original valley view">VESPERVALE<span>AN ENDLESS EVENING</span></button>
          <div class="masthead__right micro"><span class="live-dot" aria-hidden="true"></span><span>45.2° N · THE LOOM</span><span class="weather">LIGHT VARIABLE</span></div>
        </header>

        <aside class="place-note" aria-label="Current location">
          <span class="place-note__number micro">I &nbsp; / &nbsp; THE WESTERN BANK</span>
          <p>The Hollow Tree</p>
          <span class="place-note__detail">Older than the river's memory.<br>Touch the bark. Wait for an answer.</span>
        </aside>

        <aside class="vertical-time" aria-label="Time of day dial">
          <span class="micro vertical-time__title">HOUR</span>
          <div class="vertical-time__line" aria-hidden="true"><i data-dial-marker></i></div>
          <input class="vertical-range" type="range" min="0" max="24" step="0.01" value="17.6667" aria-label="Time of day in hours" data-time />
          <div class="vertical-time__ticks">
            <button type="button" data-hour="0"><span>00</span><small>MIDNIGHT</small></button>
            <button type="button" data-hour="6"><span>06</span><small>DAWN</small></button>
            <button type="button" data-hour="12"><span>12</span><small>NOON</small></button>
            <button type="button" data-hour="18"><span>18</span><small>VESPERS</small></button>
            <button type="button" data-hour="24"><span>24</span><small>NIGHT</small></button>
          </div>
        </aside>

        <div class="explore-hint micro"><span>DRAG TO WANDER</span><i></i><span>SCROLL TO DRAW NEAR</span><i></i><span>H FOR STILLNESS</span></div>

        <footer class="control-rail" aria-label="Valley controls">
          <div class="rail-primary">
            <div class="mode-switch" role="group" aria-label="Day or night">
              <button type="button" data-mode="day" aria-pressed="true"><span class="sun-mark" aria-hidden="true"></span>DAY</button>
              <button type="button" data-mode="night" aria-pressed="false"><span class="moon-mark" aria-hidden="true"></span>NIGHT</button>
            </div>
            <div class="time-display" aria-live="polite"><span data-readout>17:40</span><small class="micro" data-period>GOLDEN HOUR</small></div>
          </div>

          <div class="timeline">
            <input type="range" min="0" max="24" step="0.01" value="17.6667" aria-label="Scrub time from midnight to midnight" data-time />
            <div class="timeline__ticks micro" aria-hidden="true"><span>00</span><span>06 · DAWN</span><span>12 · NOON</span><span>18 · DUSK</span><span>24</span></div>
          </div>

          <div class="rail-options">
            <button class="text-control auto-control" type="button" data-auto aria-pressed="false"><span class="cycle-mark" aria-hidden="true">↻</span><span>AUTO CYCLE</span></button>
            <label class="quality-control micro">QUALITY
              <select data-quality aria-label="Rendering quality">
                <option value="auto">AUTO</option><option value="high">HIGH</option><option value="low">LOW</option>
              </select>
            </label>
            <button class="sound-control" type="button" data-sound aria-label="Enable procedural valley ambience" aria-pressed="false">
              <span class="sound-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span><span data-sound-label>SOUND OFF</span>
            </button>
          </div>
        </footer>
      </div>

      <div class="tree-label micro" data-tree-label role="status">THE HOLLOW TREE <span>TOUCH TO WAKE</span></div>
      <div class="valley-response" data-response role="status">The valley answers.</div>
      <div class="photo-hint micro" data-photo-hint>PRESS H TO RETURN</div>
    `;
    this.veil = container.querySelector('[data-veil]') as HTMLElement;
    this.hud = container.querySelector('[data-hud]') as HTMLElement;
    this.ranges = Array.from(container.querySelectorAll<HTMLInputElement>('[data-time]'));
    this.readout = container.querySelector('[data-readout]') as HTMLElement;
    this.period = container.querySelector('[data-period]') as HTMLElement;
    this.modeButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('[data-mode]'));
    this.autoButton = container.querySelector('[data-auto]') as HTMLButtonElement;
    this.soundButton = container.querySelector('[data-sound]') as HTMLButtonElement;
    this.photoHint = container.querySelector('[data-photo-hint]') as HTMLElement;
    this.treeLabel = container.querySelector('[data-tree-label]') as HTMLElement;
    this.response = container.querySelector('[data-response]') as HTMLElement;

    (container.querySelector('[data-enter]') as HTMLButtonElement).addEventListener('click', () => this.enter(callbacks.onEnter));
    this.ranges.forEach((range) => {
      range.addEventListener('input', () => {
        callbacks.onTime(Number(range.value));
        callbacks.onActivity();
      });
    });
    this.modeButtons.forEach((button) => button.addEventListener('click', () => {
      callbacks.onMode(button.dataset.mode as DayMode);
      callbacks.onActivity();
    }));
    this.autoButton.addEventListener('click', () => {
      if (this.autoButton.getAttribute('aria-pressed') === 'true') callbacks.onTime(Number(this.ranges[0].value));
      else callbacks.onMode('auto');
      callbacks.onActivity();
    });
    (container.querySelector('[data-quality]') as HTMLSelectElement).addEventListener('change', (event) => {
      callbacks.onQuality((event.target as HTMLSelectElement).value as Quality);
    });
    this.soundButton.addEventListener('click', async () => {
      const enabled = await callbacks.onSound();
      this.setSound(enabled);
    });
    container.querySelectorAll<HTMLButtonElement>('[data-hour]').forEach((button) => button.addEventListener('click', () => callbacks.onTime(Number(button.dataset.hour))));
    container.querySelectorAll<HTMLElement>('[data-reset]').forEach((button) => button.addEventListener('click', callbacks.onReset));

    const wake = () => this.wakeChrome();
    document.addEventListener('pointermove', wake, { passive: true });
    document.addEventListener('keydown', wake);
    this.hud.addEventListener('pointerenter', wake);
    this.wakeChrome();
  }

  enter(onEnter?: () => void): void {
    if (this.entered) return;
    this.entered = true;
    this.veil.classList.add('is-leaving');
    this.hud.classList.add('is-entered');
    document.body.classList.add('has-entered');
    onEnter?.();
    window.setTimeout(() => { this.veil.hidden = true; }, 1250);
    this.wakeChrome();
  }

  update(hour: number, mode: DayMode): void {
    const value = hour >= 23.995 ? 24 : hour;
    this.ranges.forEach((range) => {
      if (document.activeElement !== range) range.value = String(value);
      range.setAttribute('aria-valuetext', formatTime(hour));
    });
    this.readout.textContent = formatTime(hour);
    this.period.textContent = hour < 5 || hour >= 21 ? 'THE DEEP NIGHT' : hour < 8 ? 'FIRST LIGHT' : hour < 16 ? 'DAYLIGHT' : hour < 19 ? 'GOLDEN HOUR' : 'VESPERS';
    this.modeButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    this.autoButton.setAttribute('aria-pressed', String(mode === 'auto'));
    this.autoButton.classList.toggle('is-active', mode === 'auto');
    document.documentElement.style.setProperty('--time-progress', String(hour / 24));
  }

  setSound(enabled: boolean): void {
    this.soundButton.setAttribute('aria-pressed', String(enabled));
    this.soundButton.setAttribute('aria-label', enabled ? 'Mute procedural valley ambience' : 'Enable procedural valley ambience');
    const label = this.soundButton.querySelector('[data-sound-label]');
    if (label) label.textContent = enabled ? 'SOUND ON' : 'SOUND OFF';
    this.soundButton.classList.toggle('is-active', enabled);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    document.body.classList.toggle('photo-mode', !visible);
    if (!visible) {
      this.photoHint.classList.remove('is-visible');
      requestAnimationFrame(() => this.photoHint.classList.add('is-visible'));
    } else {
      this.photoHint.classList.remove('is-visible');
    }
  }

  showTreeLabel(clientX: number, clientY: number): void {
    if (this.treeLabelShown || !this.entered || !this.visible) return;
    this.treeLabelShown = true;
    this.treeLabel.style.left = `${Math.min(window.innerWidth - 180, clientX + 18)}px`;
    this.treeLabel.style.top = `${Math.max(80, clientY - 24)}px`;
    this.treeLabel.classList.add('is-visible');
    window.setTimeout(() => this.treeLabel.classList.remove('is-visible'), 2800);
  }

  showResponse(): void {
    window.clearTimeout(this.responseTimer);
    this.response.classList.add('is-visible');
    this.responseTimer = window.setTimeout(() => this.response.classList.remove('is-visible'), 2600);
  }

  private wakeChrome(): void {
    window.clearTimeout(this.idleTimer);
    this.hud.classList.remove('is-idle');
    this.idleTimer = window.setTimeout(() => {
      if (!this.hud.matches(':hover') && !this.hud.contains(document.activeElement)) this.hud.classList.add('is-idle');
    }, 5200);
  }
}
