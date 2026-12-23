// Native scrolling for the race journey. No smooth scroll library takes over the wheel, so trackpad momentum, keyboard and
// assistive scrolling stay the browser's own. Jumps the page makes itself are flagged, so the lap can tell a jump
// through it (a tow) from a drive.

import { reducedMotion } from '../site/reduced-motion';

export { reducedMotion };
export { isLocked, lockScroll } from '../site/scroll-lock';

let jumps = 0;

/** True while a jump started by scrollToY or scrollToHash is still travelling. */
export const isJumping = () => jumps > 0;

// scrollend where the browser has it; the timer covers the rest
const settled = () =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      removeEventListener('scrollend', done);
      resolve();
    };
    const timer = setTimeout(done, 1600);
    addEventListener('scrollend', done);
  });

/** Scrolls the page to y (smoothly unless the visitor asked for reduced motion) and resolves once it arrives. */
export const scrollToY = async (y: number) => {
  const top = Math.max(0, Math.min(Math.round(y), document.documentElement.scrollHeight - innerHeight));
  if (Math.abs(top - scrollY) < 2) return;
  jumps++;
  const arrived = settled();
  scrollTo({ top, behavior: reducedMotion() ? 'auto' : 'smooth' });
  await arrived;
  jumps--;
};

/** Scrolls to the element a #hash names, clear of the page's bar as its scroll margin asks, and puts the hash in the address bar; resolves on arrival. */
export const scrollToHash = (hash: string) => {
  const el = document.querySelector<HTMLElement>(hash);
  if (!el) return Promise.resolve();
  history.replaceState(history.state, '', hash);
  return scrollToY(el.getBoundingClientRect().top + scrollY - (parseFloat(getComputedStyle(el).scrollMarginTop) || 0));
};

/** A left click with no modifier: the only click a link may turn into an in page scroll; the rest keep the browser's meaning. */
export const plainClick = (e: { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
