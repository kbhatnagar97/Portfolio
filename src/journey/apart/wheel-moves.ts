// The take-apart's choreography: for a share of the scroll, how far apart the wheel is, how it is turned and which of
// the four steps is up. Plain numbers, so the page can read it before three.js loads.
import type { IPose } from '../wheel/model/framing';

export interface IApart {
  /** How far the layers are apart, 0 to 1. */
  open: number;
  /** How far the wheel has left its place in the hero for the middle of the stage, 0 to 1. */
  glide: number;
  readonly pose: IPose;
}

type TKey = readonly [at: number, x: number, y: number, z: number];

/** The share of the scroll each step starts at; the last one ends where the wheel goes back together. */
export const STEP_AT = [0.34, 0.475, 0.605, 0.735] as const;
export const CLOSE_FROM = 0.87;
const OPEN = { from: 0.08, to: 0.34 } as const;
const GLIDE_TO = 0.16;

// turned to its side for the electronics, then round to the back for the quick release, and on round to the front. A
// screen held upright looks down on the wheel instead, so its layers run down the screen
const WIDE: readonly TKey[] = [
  [0.16, 0.14, -0.3, 0],
  [0.34, 0.26, -0.84, 0],
  [0.475, 0.24, -1.0, 0],
  [0.605, 0.26, -1.2, 0],
  [0.735, 0.2, -2.2, 0],
  [0.87, 0.2, -2.45, 0],
  [1, 0.04, -2 * Math.PI, 0],
];
const TALL: readonly TKey[] = [
  [0.16, 0.5, -0.3, 0],
  [0.34, 1.0, -0.42, 0],
  [0.475, 1.02, -0.3, 0],
  [0.605, 1.2, -0.12, 0],
  [0.735, 0.92, -2.7, 0],
  [0.87, 0.86, -2.95, 0],
  [1, 0.04, -2 * Math.PI, 0],
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

/** Writes the choreography at p, 0 to 1, into out. rest is the pose the hero holds before it starts. */
export const apartAt = (p: number, tall: boolean, rest: Readonly<IPose>, out: IApart): IApart => {
  const keys = tall ? TALL : WIDE;
  let [t0, x0, y0, z0]: TKey = [0, rest.x, rest.y, rest.z];
  for (const [t1, x1, y1, z1] of keys) {
    if (p <= t1) {
      const k = smooth((p - t0) / (t1 - t0));
      out.pose.x = x0 + (x1 - x0) * k;
      out.pose.y = y0 + (y1 - y0) * k;
      out.pose.z = z0 + (z1 - z0) * k;
      break;
    }
    [t0, x0, y0, z0] = [t1, x1, y1, z1];
  }
  out.open = clamp01((p - OPEN.from) / (OPEN.to - OPEN.from)) * (1 - smooth((p - CLOSE_FROM) / (1 - CLOSE_FROM)));
  out.glide = smooth(p / GLIDE_TO);
  return out;
};

/** The step showing at p: -1 before the first and once the wheel closes. */
export const stepAt = (p: number) => {
  if (p < STEP_AT[0] - 0.03 || p > CLOSE_FROM + 0.02) return -1;
  let step = 0;
  for (let i = 1; i < STEP_AT.length; i++) if (p >= STEP_AT[i] - 0.03) step = i;
  return step;
};
