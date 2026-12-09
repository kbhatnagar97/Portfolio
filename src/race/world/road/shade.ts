// The floodlight pools are many metres wide and change slowly along s, so per vertex values carry them without a texture.
import type { BufferAttribute } from 'three';
import type { IBuildJob } from '../../contracts';
import { timedJobs, type ITask } from './slices';

const GROUND_H = 0.05;
const SLOTS = 60; // a desktop needs a handful, a slow phone the rest

export type TSunAt = (s: number, d: number, height: number) => number;

/** Track points in, pool visibility out, one per vertex. */
export interface IShadeTarget {
  readonly points: BufferAttribute; // (s, d, h) triples, or (s, d, surface) on the road ribbon
  readonly out: BufferAttribute;
  readonly ground: boolean; // the road ribbon: every point lies on the ground
}

const bake = (target: IShadeTarget, sunAt: TSunAt): ITask => {
  const points = target.points.array;
  const out = target.out.array;
  // neighbouring points of one wall or fence column share a value
  let [ls, ld, lh, lv] = [NaN, NaN, NaN, 1];
  return {
    units: points.length / 3,
    unit(k) {
      const [s, d] = [points[k * 3], points[k * 3 + 1]];
      const h = target.ground ? GROUND_H : points[k * 3 + 2];
      if (!(Math.abs(s - ls) < 0.05 && Math.abs(d - ld) < 0.15 && Math.abs(h - lh) < 0.2)) {
        [ls, ld, lh] = [s, d, h];
        lv = sunAt(s, d, h);
      }
      out[k] = lv;
    },
    finish() {
      target.out.needsUpdate = true;
    },
  };
};

/** Jobs that bake every target; the targets are read when the first job runs, after the ribbons exist. */
export const shadeJobs = (sunAt: TSunAt, targets: () => readonly IShadeTarget[]): IBuildJob[] =>
  timedJobs('road shade', SLOTS, 0.1, () => targets().map((target) => bake(target, sunAt)));
