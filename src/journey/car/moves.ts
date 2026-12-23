// The car's take-apart as numbers: where every component goes and how the camera walks round while they do.
import type { TComponent } from './split';
import type { TInternal } from './internals';

type TAway = readonly [x: number, y: number, z: number];

/** Where each component sits when the car is fully apart, metres from its place; -Z is forward. */
export const AWAY: Readonly<Record<TComponent, TAway>> = {
  chassis: [0, 0, 0],
  nose: [0, 0.1, -0.75],
  frontWing: [0, -0.02, -1.35],
  halo: [0, 0.62, 0],
  cover: [0, 1.2, 0.3],
  podLeft: [-0.95, 0.12, 0],
  podRight: [0.95, 0.12, 0],
  floor: [0, -0.42, 0.1],
  rearWing: [0, 0.5, 1.25],
  tail: [0, 0.1, 0.42], // bolted to the gearbox, so it goes where the gearbox goes
  wheelFL: [-0.8, 0, -0.3],
  wheelFR: [0.8, 0, -0.3],
  wheelRL: [-0.8, 0, 0.62],
  wheelRR: [0.8, 0, 0.62],
  front: [0, 0, -0.12],
  rear: [0, 0, 0.5],
};
export const AWAY_INSIDE: Readonly<Record<TInternal, TAway>> = {
  cell: [0, 0.06, 0.02],
  engine: [0, 0.22, 0.1],
  turbo: [0, 0.46, 0.28],
  gearbox: [0, 0.1, 0.42],
  radiatorLeft: [-0.36, 0.1, 0],
  radiatorRight: [0.36, 0.1, 0],
};
export const HELMET_AWAY = 0.42;

/** The share of the opening each group moves over: the wings and wheels leave first, the engine rises last. */
export const ORDER: Readonly<Record<TComponent, readonly [from: number, to: number]>> = {
  frontWing: [0, 0.55],
  rearWing: [0, 0.55],
  wheelFL: [0.08, 0.6],
  wheelFR: [0.08, 0.6],
  wheelRL: [0.08, 0.6],
  wheelRR: [0.08, 0.6],
  nose: [0.12, 0.66],
  podLeft: [0.22, 0.76],
  podRight: [0.22, 0.76],
  cover: [0.28, 0.86],
  halo: [0.34, 0.86],
  floor: [0.3, 0.9],
  tail: [0.42, 1],
  front: [0.3, 0.9],
  rear: [0.3, 0.9],
  chassis: [0, 1],
};
export const INSIDE_ORDER = [0.42, 1] as const;

export const CAR_STEP_AT = [0.2, 0.37, 0.54, 0.71] as const;
export const CAR_CLOSE = 0.86;
const OPEN = { from: 0.1, to: 0.36 } as const;

export interface ICarShot {
  open: number;
  /** Degrees round the car: 0 straight ahead of its nose, growing toward its left. */
  turn: number;
  /** Degrees above the ground. */
  rise: number;
  /** Metres of the car the frame spans across a wide screen and across a tall one, and the point it looks at. */
  span: number;
  tall: number;
  y: number;
  z: number;
}

type TKey = readonly [at: number, turn: number, rise: number, span: number, y: number, z: number, tall: number];

// a slow three quarter walk: nose first, over the cockpit, down onto the engine from behind, up until all four tyres
// stand clear of the bodywork, and home
const KEYS: readonly TKey[] = [
  [0, 38, 9, 6.4, 0.45, 0, 5.6],
  [0.2, 52, 16, 8.6, 0.55, -0.4, 7.7],
  [0.37, 74, 22, 9, 0.7, -0.5, 8.2],
  [0.54, 124, 30, 6.9, 0.6, 0.45, 6.5],
  [0.71, 157, 40, 8.4, 0.35, 0.1, 5.4],
  [0.86, 205, 14, 8.2, 0.5, 0, 7],
  [1, 322, 8, 6.4, 0.45, 0, 5.6],
];

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (x: number) => {
  const t = clamp01(x);
  return t * t * (3 - 2 * t);
};

export const carShotAt = (p: number, out: ICarShot): ICarShot => {
  let k = 1;
  while (k < KEYS.length - 1 && KEYS[k][0] < p) k++;
  const a = KEYS[k - 1];
  const b = KEYS[k];
  const t = smooth((p - a[0]) / (b[0] - a[0]));
  const mix = (i: 1 | 2 | 3 | 4 | 5 | 6) => a[i] + (b[i] - a[i]) * t;
  out.turn = mix(1);
  out.rise = mix(2);
  out.span = mix(3);
  out.y = mix(4);
  out.z = mix(5);
  out.tall = mix(6);
  out.open = clamp01((p - OPEN.from) / (OPEN.to - OPEN.from)) * (1 - smooth((p - CAR_CLOSE) / (1 - CAR_CLOSE)));
  return out;
};

export const carStepAt = (p: number) => {
  if (p < CAR_STEP_AT[0] - 0.05 || p > CAR_CLOSE + 0.03) return -1;
  let step = 0;
  for (let i = 1; i < CAR_STEP_AT.length; i++) if (p >= CAR_STEP_AT[i] - 0.06) step = i;
  return step;
};
