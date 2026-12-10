// Brings the live wheel to the hero once the page has painted, and ties it to the legend links: hovering either lights
// the same button, pressing a cap clicks its link, and START dives into the screen before it leaves for the race.
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { reducedMotion, scrollToHash } from '../smooth';
import { DIVE_CODE, type IWheelButton, type TWheelCode } from './buttons';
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

export const useWheel = (hero: RefObject<HTMLElement | null>, box: RefObject<HTMLElement | null>) => {
  const stage = useRef<IWheelStage | null>(null);
  const [lit, setLit] = useState<TWheelCode | null>(null);

  useEffect(() => {
    const heroEl = hero.current;
    const boxEl = box.current;
    if (!heroEl || !boxEl || saveData()) return;
    let gone = false;
    // a cap press is a click on its legend link, so both share one route, one analytics event and one dive
    const press = (code: TWheelCode) => heroEl.querySelector<HTMLAnchorElement>(`a[data-wheel="${code}"]`)?.click();
    const stop = afterLoadAndIdle(() => {
      import('./stage')
        .then(({ mountWheel }) => mountWheel({ hero: heroEl, box: boxEl, calm: reducedMotion(), onLight: setLit, onPress: press }))
        .then((s) => {
          if (gone) s?.dispose();
          else stage.current = s;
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
  }, [hero, box]);

  const light = (code: TWheelCode | null) => stage.current?.light(code);

  const go = (e: MouseEvent<HTMLAnchorElement>, b: IWheelButton) => {
    // modified clicks keep the browser's own meaning, such as a new tab
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (b.href.startsWith('#')) {
      if (!document.querySelector(b.href)) return;
      e.preventDefault();
      scrollToHash(b.href);
      return;
    }
    const live = stage.current;
    if (b.code !== DIVE_CODE || !live) return;
    e.preventDefault();
    void live.dive().then(() => location.assign(b.href));
  };

  return { lit, light, go };
};
