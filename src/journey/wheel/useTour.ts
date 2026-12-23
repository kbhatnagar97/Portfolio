// Nothing hovers on a touch screen, so there the wheel introduces itself: while the page rests at the top it lights its
// buttons one after the other, each with its name, and falls silent for a while whenever a finger lands on the hero.
import { useEffect, useRef, type RefObject } from 'react';
import { reducedMotion } from '../scroll';
import { WHEEL_BUTTONS, type TWheelCode } from './buttons';

const FIRST_MS = 2600; // the visitor reads the name first
const EACH_MS = 2100;
const DARK_MS = 260; // between two names
const QUIET_MS = 7000; // after a touch
const REST = 0.004; // of the take-apart's scroll: further than this the wheel has left its place
// the places people look for first, then the rest
const ORDER: readonly TWheelCode[] = ['BB+', 'FAIL', '-10', 'REV', '+1', 'BB-', 'DRINK', 'RADIO', 'PIT', 'N'];
const TOUR = [...ORDER, ...WHEEL_BUTTONS.map((b) => b.code).filter((code) => !ORDER.includes(code))];

export const useTour = (hero: RefObject<HTMLElement | null>, share: RefObject<number>, light: (code: TWheelCode | null) => void) => {
  const lit = useRef(light);
  useEffect(() => {
    lit.current = light;
  });

  useEffect(() => {
    const el = hero.current;
    if (!el || !matchMedia('(hover: none)').matches || reducedMotion()) return;
    let at = 0;
    let named = false;
    let quietUntil = performance.now() + FIRST_MS;
    let timer = 0;
    const next = () => {
      const rests = share.current < REST && !document.hidden && performance.now() >= quietUntil;
      if (named) {
        lit.current(null);
        named = false;
        timer = window.setTimeout(next, DARK_MS);
        return;
      }
      if (rests) {
        lit.current(TOUR[at++ % TOUR.length]);
        named = true;
      }
      timer = window.setTimeout(next, rests ? EACH_MS : 400);
    };
    timer = window.setTimeout(next, FIRST_MS);
    const hush = () => {
      quietUntil = performance.now() + QUIET_MS;
      named = false; // whatever the finger lit stays lit
    };
    const left = () => {
      if (!named || share.current < REST) return;
      lit.current(null);
      named = false;
    };
    el.addEventListener('pointerdown', hush, { passive: true });
    addEventListener('scroll', left, { passive: true });
    return () => {
      clearTimeout(timer);
      el.removeEventListener('pointerdown', hush);
      removeEventListener('scroll', left);
    };
  }, [hero, share]);
};
