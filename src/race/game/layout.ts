// Where every pickup sits (gdd 7): chips by their class, sparks on the racing line at each half second of the
// reference lap, tool sparks spread along their trails. DOM free and built once after the reference lap.
import type { IChip, ITrack, ITrail } from '../contracts';
import type { ILine, ILinePoint } from '../sim/line';
import { REACH_MARGIN } from '../sim/vehicle';

export const CHIP_RADIUS = { line: 1.6, slalom: 1.4, fork: 1.4 } as const;
export const SPARK_RADIUS = 1.2;
const SLALOM_OFFSET = 2.75;
const FORK_OFFSET = 2.6;
const INSIDE_REACH = 0.3; // a chip off the line stays this far inside the car's reach
const SPARK_EVERY_MS = 500;
const CLEAR_M = 10; // sparks and tool sparks keep this far from chips
const GRID_CLEAR_M = 10; // no spark this close to the line on either side: the car stands on the grid there
const TOOLS_PER_TRAIL = 8;
const NUDGE_STEP_M = 0.5;

/** Pickups in lap order; s and d per item. */
export interface ILayout {
  readonly chipD: Float32Array; // by chip index
  readonly chipRadius: Float32Array;
  readonly sparkS: Float32Array;
  readonly sparkD: Float32Array;
  readonly sparkRed: Uint8Array; // 1 between a corner's brake point and its apex: the chevrons that teach braking
  readonly toolS: Float32Array; // trail by trail, 8 each
  readonly toolD: Float32Array;
}

export const createLayout = (track: ITrack, line: ILine, chips: readonly IChip[], trails: readonly ITrail[], atMs: Float32Array, lapMs: number): ILayout => {
  const { wallLeft, wallRight, count } = track.tables;
  const point: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const lineD = (s: number) => {
    point.s = s;
    return line.sample(point).d;
  };
  const reach = (s: number, left: boolean) => {
    const cell = Math.min(count - 1, Math.floor(s));
    return (left ? wallLeft[cell] : wallRight[cell]) - REACH_MARGIN - INSIDE_REACH;
  };
  const clear = (s: number, from: readonly number[]) => from.every((other) => Math.abs(track.delta(s, other)) >= CLEAR_M);

  const chipD = new Float32Array(chips.length);
  const chipRadius = new Float32Array(chips.length);
  chips.forEach((chip, i) => {
    const centre = lineD(chip.s);
    const left = reach(chip.s, true);
    const right = reach(chip.s, false);
    const sign = chip.side === 'left' ? 1 : -1;
    chipRadius[i] = CHIP_RADIUS[chip.placement];
    if (chip.placement === 'slalom') chipD[i] = Math.max(-right, Math.min(left, centre + sign * SLALOM_OFFSET));
    else if (chip.placement === 'fork') chipD[i] = Math.max(-right + FORK_OFFSET, Math.min(left - FORK_OFFSET, centre)) + sign * FORK_OFFSET;
    else chipD[i] = centre;
  });
  const chipS = chips.map((chip) => chip.s);

  // tool sparks: evenly along each trail, then nudged the least distance that clears every chip
  const tools: number[] = [];
  for (const trail of trails) {
    const span = trail.to - trail.from;
    for (let k = 0; k < TOOLS_PER_TRAIL; k++) {
      const even = trail.from + ((k + 0.5) * span) / TOOLS_PER_TRAIL;
      let s = even;
      for (let step = NUDGE_STEP_M; !clear(s, chipS) && step <= span / 2; step += NUDGE_STEP_M) {
        if (even + step <= trail.to && clear(even + step, chipS)) s = even + step;
        else if (even - step >= trail.from && clear(even - step, chipS)) s = even - step;
      }
      tools.push(s);
    }
  }

  // sparks at every half second of the reference lap, read off the time at each metre
  const sparks: number[] = [];
  const red: number[] = [];
  const brakeZones = track.corners.filter((corner) => corner.brakeS !== null && corner.apexS !== null);
  let metre = 0;
  for (let t = SPARK_EVERY_MS; t < lapMs; t += SPARK_EVERY_MS) {
    while (metre < count - 2 && atMs[metre + 1] < t) metre++;
    const span = atMs[metre + 1] - atMs[metre];
    const s = metre + (span > 0 ? (t - atMs[metre]) / span : 0);
    if (s < GRID_CLEAR_M || s > track.length - GRID_CLEAR_M) continue;
    if (!clear(s, chipS) || !clear(s, tools)) continue;
    sparks.push(s);
    red.push(brakeZones.some((corner) => track.delta(corner.brakeS ?? 0, s) >= 0 && track.delta(s, corner.apexS ?? 0) >= 0) ? 1 : 0);
  }

  return {
    chipD,
    chipRadius,
    sparkS: Float32Array.from(sparks),
    sparkD: Float32Array.from(sparks, lineD),
    sparkRed: Uint8Array.from(red),
    toolS: Float32Array.from(tools),
    toolD: Float32Array.from(tools, lineD),
  };
};
