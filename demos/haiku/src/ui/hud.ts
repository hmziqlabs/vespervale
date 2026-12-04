import type { World } from '../scene/world';
import { Vector3 } from 'three';

export interface Hud {
  togglePhoto(): boolean;
  setPhoto(on: boolean): void;
  touch(): void;
  tick(elapsed: number): void;
  setHover(hit: boolean): void;
}

/**
 * Chrome that reacts to the scene: body mood classes, idle fade, photo mode,
 * and the once-only "the Hollow Tree" label anchored to the tree in screen space.
 */
export function mountHud(root: HTMLElement, world: World, anchor: Vector3): Hud {
  const label = root.querySelector<HTMLElement>('#tree-label');
  const hint = root.querySelector<HTMLElement>('#photo-hint');
  let photo = false;
  let lastTouch = 0;
  let labelShown = false;
  let labelUntil = 0;
  let hover = false;
  let hintUntil = 0;
  let mood = '';

  const setMood = (m: string): void => {
    if (m === mood) return;
    mood = m;
    root.classList.remove('scene-day', 'scene-dusk', 'scene-night');
    root.classList.add(m);
  };

  const hud: Hud = {
    togglePhoto() {
      hud.setPhoto(!photo);
      return photo;
    },
    setPhoto(on) {
      photo = on;
      root.classList.toggle('is-photo', on);
      if (on) {
        hintUntil = performance.now() + 2600;
      } else {
        hint?.classList.remove('is-on');
      }
    },
    touch() {
      lastTouch = performance.now();
      root.classList.remove('is-idle');
    },
    setHover(hit) {
      hover = hit;
      if (hit && !labelShown) {
        labelShown = true;
        labelUntil = performance.now() + 4200;
      }
    },
    tick(_elapsed) {
      void _elapsed;
      const now = performance.now();
      if (!photo && now - lastTouch > 3200) root.classList.add('is-idle');
      if (label) {
        const showing = hover || now < labelUntil;
        const p = world.project(anchor);
        const visible = showing && p.visible && !photo && world.state.entered;
        label.classList.toggle('is-on', visible);
        if (p.visible) {
          label.style.transform = `translate(${p.x + 18}px, ${p.y - 26}px)`;
        }
      }
      if (hint) hint.classList.toggle('is-on', photo && now < hintUntil);
      const s = world.state;
      setMood(s.nightAmount > 0.55 ? 'scene-night' : s.nightAmount > 0.2 ? 'scene-dusk' : 'scene-day');
    },
  };
  return hud;
}
