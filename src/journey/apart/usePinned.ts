// The scroll through a pinned section as a share of its room, 0 to 1. The section sits in a taller wrapper and stays put
// while the wrapper passes; the share drives a take-apart. Calm visitors get no pin, so nothing is reported for them.
import { useEffect, type RefObject } from 'react';
import { reducedMotion } from '../scroll';

export const usePinned = (pin: RefObject<HTMLElement | null>, section: RefObject<HTMLElement | null>, onShare: (share: number, section: HTMLElement) => void) => {
  useEffect(() => {
    const track = pin.current;
    const el = section.current;
    if (!track || !el || reducedMotion()) return;
    let last = -1;
    const follow = () => {
      const height = el.offsetHeight;
      // a section taller than the screen scrolls to its end first, then pins by its bottom edge
      const over = Math.max(0, height - innerHeight);
      el.style.setProperty('--pin-top', `${-over}px`);
      const room = track.offsetHeight - height;
      const share = room > 0 ? Math.min(1, Math.max(0, (-track.getBoundingClientRect().top - over) / room)) : 0;
      if (share === last) return;
      last = share;
      el.style.setProperty('--apart', share.toFixed(4));
      onShare(share, el);
    };
    follow();
    addEventListener('scroll', follow, { passive: true });
    const resize = new ResizeObserver(follow);
    resize.observe(el);
    return () => {
      removeEventListener('scroll', follow);
      resize.disconnect();
    };
  }, [pin, section]); // eslint-disable-line react-hooks/exhaustive-deps -- onShare only reads refs and sets state
};
