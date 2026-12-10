// The rivals of the lap, front of the grid first, and where the visitor passes each: one plan for the lap model
// (race position, points) and the 3D script (where the cars are), so the readout and the road always agree.

export interface IRivalPlan {
  readonly code: string;
  /** Seconds the rival waits ahead of the visitor before its pass; null for the car that goes off the line. */
  readonly park: number | null;
  /** The share of the lap over which the visitor passes it. */
  readonly pass: readonly [number, number];
}

/** The last pass is the lead. */
export const PLAN: readonly IRivalPlan[] = [
  { code: 'NOR', park: 1.3, pass: [0.66, 0.73] }, // on the Strip, by the fountains
  { code: 'LEC', park: 0.9, pass: [0.47, 0.53] }, // after the Sphere
  { code: 'RUS', park: 0.5, pass: [0.27, 0.33] }, // into turn 5
  { code: 'HUL', park: null, pass: [0.02, 0.1] }, // off the line
];

// the share of a pass window by which the visitor's car is a length clear, where the 3D script also counts the pass
const CLEAR = 0.6;

/** Lap progress from which rival k of PLAN is behind. */
export const clearAt = (k: number) => PLAN[k].pass[0] + (PLAN[k].pass[1] - PLAN[k].pass[0]) * CLEAR;

/** The visitor's place at progress p: last on the grid, 1 once every rival is behind. */
export const positionAt = (p: number) => {
  let place = 1;
  for (let k = 0; k < PLAN.length; k++) if (p < clearAt(k)) place++;
  return place;
};
