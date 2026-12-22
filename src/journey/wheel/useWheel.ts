// Brings the live wheel to the hero once the page has painted, and ties it to the caps' DOM twins: hovering a cap or
// focusing its twin lights the same button, pressing a cap clicks its twin, and START dives into the screen before it
// leaves for the race.
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { plainClick, reducedMotion, scrollToHash } from '../scroll';
import { DIVE_CODE, type IWheelButton, type TWheelCode } from './buttons';
import type { TWheelPart } from './model/wheel';
import type { IWheelStage } from './stage';

const saveData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true;

// three.js and the wheel load after the load event and an idle moment, never ahead of the text and the still
const afterLoadAndIdle = (run: () => void) => {
  let cancelled = false;
  const idle = (cb: () => void) => ('requestIdleCallback' in window ? requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 200));
  const onLoad = () => idle(() => cancelled || run());
  if (document.readyState === 'complete') onLoad();
  else addEventListener('load', onLoad, { once: true });
  return () => {
    cancelled = true;
    removeEventListener('load', onLoad);
  };
};

/** share is the scrolled share of the take-apart, kept by the hero whether or not the live wheel has arrived. */
export const useWheel = (hero: RefObject<HTMLElement | null>, box: RefObject<HTMLElement | null>, share: RefObject<number>) => {
  const stage = useRef<IWheelStage | null>(null);
  const [lit, setLit] = useState<TWheelCode | null>(null);

  useEffect(() => {
    const heroEl = hero.current;
    const boxEl = box.current;
    if (!heroEl || !boxEl || saveData()) return;
    let gone = false;
    // a cap press is a click on its twin link, so both share one route, one analytics event and one dive
    const press = (code: TWheelCode) => heroEl.querySelector<HTMLAnchorElement>(`a[data-wheel="${code}"]`)?.click();
    const callouts = [...heroEl.querySelectorAll<HTMLElement>('[data-part]')].map((el) => ({ part: el.dataset.part as TWheelPart, el }));
    const stop = afterLoadAndIdle(() => {
      import('./stage')
        .then(({ mountWheel }) => mountWheel({ hero: heroEl, box: boxEl, calm: reducedMotion(), callouts, onLight: setLit, onPress: press }))
        .then((s) => {
          if (gone) s?.dispose();
          else {
            stage.current = s;
            s?.apart(share.current);
          }
        })
        // a failed chunk or shader leaves the poster still in place, which is a complete hero on its own
        .catch((err: unknown) => {
          if (import.meta.env.DEV) console.warn('[wheel]', err);
        });
    });
    if (import.meta.env.DEV && location.search.includes('wheel-lab')) void import('./lab').then((lab) => lab.installLab());
    return () => {
      gone = true;
      stop();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [hero, box, share]);

  // the poster still has no stage, so the twins light themselves there
  const light = (code: TWheelCode | null) => (stage.current ? stage.current.light(code) : setLit(code));

  const go = (e: MouseEvent<HTMLAnchorElement>, b: IWheelButton) => {
    if (!plainClick(e)) return;
    if (b.href.startsWith('#')) {
      if (!document.querySelector(b.href)) return;
      e.preventDefault();
      void scrollToHash(b.href);
      return;
    }
    const live = stage.current;
    if (b.code !== DIVE_CODE || !live) return;
    e.preventDefault();
    void live.dive().then(() => location.assign(b.href));
  };

  const apart = (p: number) => stage.current?.apart(p);

  return { lit, light, go, apart };
};
