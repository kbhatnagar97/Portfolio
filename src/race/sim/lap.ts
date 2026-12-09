// One race distance alone from the last grid slot (v3 section 6): the reference race and the lab's paces run it. Step
// by step, so the game can slice it into load jobs.
import type { ITrack } from '../contracts';
import { createAutopilot, type IAutopilot } from './autopilot';
import { PLAYER_SLOT } from './field';
import type { ILine } from './line';
import { createVehicle, type IVehicle, type IVehicleSpec } from './vehicle';

export const STEP_S = 1 / 120;
const GIVE_UP_S = 600; // a race that never ends is a broken tuning, not a slow race

/** What one race leaves behind; times in seconds from lights out. */
export interface IRaceRecord {
  timeS: number; // NaN until the line is reached after one lap
  readonly sectorsS: Float64Array; // the three splits
  walls: number; // contacts and scrapes on the way
}

export interface IRaceRun {
  readonly vehicle: IVehicle;
  readonly pilot: IAutopilot;
  readonly record: IRaceRecord;
  timeS: number;
  /** One fixed step; true once the race is complete or abandoned. */
  step(): boolean;
}

/** The racing line at factor times its limit with a steady throttle, from grid slot 12 to the line after one lap. */
export const createRaceRun = (track: ITrack, line: ILine, factor: number, throttle: number, spec: IVehicleSpec = { power: 1, drag: 1 }): IRaceRun => {
  const vehicle = createVehicle(track, spec);
  const pilot = createAutopilot(track, line, vehicle);
  pilot.factor = factor;
  pilot.throttle = throttle;
  const { car } = vehicle;
  const startAt = track.delta(0, track.grid[PLAYER_SLOT]);
  const marks = [track.sectors[1].from, track.sectors[2].from, track.length];
  const record: IRaceRecord = { timeS: NaN, sectorsS: new Float64Array(3), walls: 0 };
  let sector = 0;
  let sectorFrom = 0;
  vehicle.place(track.grid[PLAYER_SLOT], track.gridD[PLAYER_SLOT], 0);
  car.distance = 0;

  const run: IRaceRun = {
    vehicle,
    pilot,
    record,
    timeS: 0,
    step() {
      if (!Number.isNaN(record.timeS) || run.timeS > GIVE_UP_S) return true;
      const before = startAt + car.distance;
      vehicle.step(pilot.drive(), STEP_S);
      run.timeS += STEP_S;
      if (vehicle.events.impact > 0 || vehicle.events.scrape) record.walls++;
      const after = startAt + car.distance;
      while (sector < 3 && after >= marks[sector]) {
        const time = run.timeS - (STEP_S * (after - marks[sector])) / Math.max(1e-6, after - before);
        record.sectorsS[sector] = time - sectorFrom;
        sectorFrom = time;
        sector++;
      }
      if (sector === 3) record.timeS = sectorFrom;
      return sector === 3 || run.timeS > GIVE_UP_S;
    },
  };
  return run;
};
