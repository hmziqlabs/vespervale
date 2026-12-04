export interface Veil {
  hide(): void;
  isVisible(): boolean;
}

/** The opening title veil. The scene keeps running behind it. */
export function mountVeil(root: HTMLElement, onEnter: () => void): Veil {
  const button = root.querySelector<HTMLButtonElement>('#enter');
  let visible = true;
  button?.addEventListener('click', () => onEnter());
  button?.focus({ preventScroll: true });
  return {
    hide() {
      if (!visible) return;
      visible = false;
      root.classList.add('is-leaving');
      window.setTimeout(() => {
        root.hidden = true;
      }, 1500);
    },
    isVisible: () => visible,
  };
}
