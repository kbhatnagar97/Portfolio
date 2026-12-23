// Moves the part names of a take-apart over their parts. Imported by the 3D stages only.
import { MathUtils, type Camera, type Vector3 } from 'three';

export interface ICallout {
  readonly part: string;
  readonly el: HTMLElement;
}

const EDGE = 10; // px a name keeps clear of the screen's sides
const LEADER = 46; // px from a part up to its name, as in apart.scss
const ROW = 32; // px a name and the air under it take

/** The callout elements a take-apart's panel rendered inside root. */
export const calloutsIn = (root: HTMLElement): ICallout[] => [...root.querySelectorAll<HTMLElement>('[data-part]')].map((el) => ({ part: el.dataset.part ?? '', el }));

/** Returns the mover: it takes each part's place in world space from at() and its size on a w by h stage. */
export const createCallouts = (callouts: readonly ICallout[], at: (part: string, out: Vector3) => Vector3, point: Vector3) => {
  const widths = new Map<HTMLElement, number>();
  const widthOf = (el: HTMLElement) => {
    let w = widths.get(el);
    if (w === undefined) widths.set(el, (w = (el.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0));
    return w;
  };
  const placed: { left: number; right: number; top: number }[] = [];
  return (camera: Camera, w: number, h: number) => {
    placed.length = 0;
    for (const { part, el } of callouts) {
      at(part, point).project(camera);
      const x = (point.x * 0.5 + 0.5) * w;
      el.style.setProperty('--x', `${Math.round(x)}px`);
      el.style.setProperty('--y', `${Math.round((0.5 - point.y * 0.5) * h)}px`);
      // the name slides along its leader's foot rather than off the screen
      const half = widthOf(el) / 2 + EDGE;
      const middle = MathUtils.clamp(x, half, Math.max(half, w - half));
      el.style.setProperty('--slide', `${Math.round(middle - x)}px`);
      if (!el.classList.contains('is-on')) continue;
      // a name that would cover one already placed stands on a taller leader
      const foot = (0.5 - point.y * 0.5) * h - LEADER;
      let lift = 0;
      while (lift < ROW * 5 && placed.some((p) => middle - half < p.right && middle + half > p.left && Math.abs(foot - lift - p.top) < ROW)) lift += ROW / 2;
      placed.push({ left: middle - half, right: middle + half, top: foot - lift });
      el.style.setProperty('--lift', `${lift}px`);
    }
  };
};
