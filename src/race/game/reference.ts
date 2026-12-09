// The reference lap of gdd 5.10, run once at load in slices: T_A and its splits, the speed and the time at every metre
// (corner grades, sparks, the medal target projection) and the reference ghost.
import type { ITrack } from '../contracts';
import type { ILine } from '../sim/line';
import { createLapRun } from '../sim/lap';
import { createGhostLap, recordGhost, type IGhostLap, type IStepClock } from './ghost';

const STEPS_PER_SLICE = 700; // about 3 ms on a mid phone

export interface IReference {
  lapMs: number; // T_A; NaN until the run is done
  readonly sectorsMs: [number, number, number];
  readonly vRef: Float32Array; // speed at each metre of s, m/s
  readonly atMs: Float32Array; // lap time at each metre of s
  readonly ghost: IGhostLap;
  /** One slice of the run; true when the lap is complete. */
  slice(): boolean;
}

export const createReference = (track: ITrack, line: ILine): IReference => {
  const run = createLapRun(track, line, 1, 1);
  const { car } = run.vehicle;
  const ghost = createGhostLap();
  const clock: IStepClock = { fromMs: 0, toMs: 0 };
  const from = { s: 0, d: 0 };
  const reference: IReference = {
    lapMs: NaN,
    sectorsMs: [NaN, NaN, NaN],
    vRef: run.record.speedAt,
    atMs: new Float32Array(track.tables.count),
    ghost,
    slice() {
      if (!Number.isNaN(reference.lapMs)) return true;
      for (let i = 0; i < STEPS_PER_SLICE; i++) {
        from.s = car.s;
        from.d = car.d;
        clock.fromMs = run.timeS * 1000;
        const done = run.step();
        clock.toMs = Math.min(run.timeS * 1000, Number.isNaN(run.record.timeS) ? Infinity : run.record.timeS * 1000);
        recordGhost(ghost, track, clock, from, car);
        if (done) return finish();
      }
      return false;
    },
  };

  const finish = () => {
    const { record } = run;
    if (Number.isNaN(record.timeS)) throw new Error('the reference lap did not finish: the simulation is mistuned');
    reference.lapMs = record.timeS * 1000;
    for (let i = 0; i < 3; i++) reference.sectorsMs[i] = record.sectorsS[i] * 1000;
    for (let i = 0; i < record.atMetre.length; i++) reference.atMs[i] = record.atMetre[i] * 1000;
    return true;
  };

  return reference;
};
