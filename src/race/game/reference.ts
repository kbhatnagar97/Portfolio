// The reference race of v3 section 6, run once at load in slices: the player's car on Pro autopilot alone from grid
// slot 12 to the line, for the purple sectors and the target when Kshitij has not recorded a race yet.
import type { IReferenceRace, ITrack } from '../contracts';
import { COPY, OWNER_LAP } from '../content';
import { createRaceRun } from '../sim/lap';
import type { ILine } from '../sim/line';

const STEPS_PER_SLICE = 700; // about 3 ms on a mid phone
export const REFERENCE_SLICES = 20; // a 2 minute race at 120 Hz is about 14 slices; the spare jobs return at once

type TWritable<T> = { -readonly [K in keyof T]: T[K] };

export interface IReference {
  readonly race: Readonly<IReferenceRace>;
  /** One slice of the run; true when the race is complete. */
  slice(): boolean;
}

export const createReference = (track: ITrack, line: ILine): IReference => {
  const run = createRaceRun(track, line, 1, 1);
  const race: TWritable<IReferenceRace> = {
    raceMs: NaN,
    sectorsMs: [NaN, NaN, NaN],
    ownerMs: OWNER_LAP?.ms ?? null,
    targetLabel: OWNER_LAP ? COPY.game.owner : COPY.game.reference,
  };
  const finish = () => {
    const { record } = run;
    if (Number.isNaN(record.timeS)) throw new Error('[race] the reference race did not finish: the simulation is mistuned');
    race.raceMs = record.timeS * 1000;
    race.sectorsMs = [record.sectorsS[0] * 1000, record.sectorsS[1] * 1000, record.sectorsS[2] * 1000];
    return true;
  };
  return {
    race,
    slice() {
      if (!Number.isNaN(race.raceMs)) return true;
      for (let i = 0; i < STEPS_PER_SLICE; i++) if (run.step()) return finish();
      return false;
    },
  };
};
