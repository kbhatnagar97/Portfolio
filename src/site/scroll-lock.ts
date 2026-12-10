// Overlays lock the page behind them so wheel and touch stay inside. A page with its own scroller (the home's smooth
// scroll) listens here, so the overlays never import it.

type TLockListener = (locked: boolean) => void;

const listeners = new Set<TLockListener>();

export const lockScroll = (locked: boolean) => {
  document.documentElement.classList.toggle('is-locked', locked);
  listeners.forEach((listener) => listener(locked));
};

/** True while an overlay holds the page. */
export const isLocked = () => document.documentElement.classList.contains('is-locked');

/** Calls listener on every lock and release; returns the unsubscribe. */
export const onScrollLock = (listener: TLockListener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
