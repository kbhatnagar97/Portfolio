// One autopilot lap from a standing start at s 0 (gdd 5.10): the reference lap, the paces the content checks measure
// and the tuning printout all run it. Step by step, so the game can slice it into load jobs.
import type { ITrack } from '../contracts';
import { createDriver } from './driver';
import type { ILine } from './line';
import { createVehicle, type IVehicle } from './vehicle';

export const STEP_S = 1 / 120;
const GIVE_UP_S = 400; // a lap that never ends is a broken tuning, not a slow lap

/** What one lap leaves behind; times in seconds from lights out. */
export interface ILapRecord {
  timeS: number; // NaN until the line is crossed again
  readonly sectorsS: Float64Array; // the three splits
  readonly atMetre: Float32Array; // when the car first reached each metre of s
  readonly speedAt: Float32Array; // its speed there, m/s
  walls: number; // contacts and scrapes on the way
}

export interface ILapRun {
  readonly vehicle: IVehicle;
  readonly record: ILapRecord;
  timeS: number;
  /** One fixed step; true once the lap is complete or abandoned. */
  step(): boolean;
}

/** The racing line at factor times its limit with a steady throttle (gdd 5.10, 9.2). */
export const createLapRun = (track: ITrack, line: ILine, factor: number, throttle: number): ILapRun => {
  const vehicle = createVehicle(track);
  const driver = createDriver(track, line, vehicle);
  const { car } = vehicle;
  const n = track.tables.count;
  const sectorStarts = [track.sectors[1].from, track.sectors[2].from];
  const record: ILapRecord = {
    timeS: NaN,
    sectorsS: new Float64Array(3),
    atMetre: new Float32Array(n),
    speedAt: new Float32Array(n),
    walls: 0,
  };
  let reached = 0; // metres of s recorded so far
  let sector = 0;
  let sectorFrom = 0;
  vehicle.place(0, line.sample({ s: 0, d: 0, slope: 0, bend: 0 }).d, 0);

  const run: ILapRun = {
    vehicle,
    record,
    timeS: 0,
    step() {
      if (!Number.isNaN(record.timeS) || run.timeS > GIVE_UP_S) return true;
      const before = car.distance;
      vehicle.step(driver.autopilot(factor, throttle, Infinity), STEP_S);
      run.timeS += STEP_S;
      if (vehicle.events.impact > 0 || vehicle.events.scrape) record.walls++;
      const after = car.distance;
      // times at whole metres and at the sector lines, interpolated inside the step
      const at = (mark: number) => run.timeS - (STEP_S * (after - mark)) / (after - before);
      while (reached < n && reached <= after) {
        record.atMetre[reached] = at(reached);
        record.speedAt[reached] = car.speed;
        reached++;
      }
      while (sector < 2 && after >= sectorStarts[sector]) {
        const time = at(sectorStarts[sector]);
        record.sectorsS[sector] = time - sectorFrom;
        sectorFrom = time;
        sector++;
      }
      if (after >= track.length) {
        record.timeS = at(track.length);
        record.sectorsS[2] = record.timeS - sectorFrom;
        return true;
      }
      return run.timeS > GIVE_UP_S;
    },
  };
  return run;
};

/** Runs a whole lap at once: Node checks and the tuning printout. */
export const driveLap = (track: ITrack, line: ILine, factor: number, throttle: number): ILapRecord => {
  const run = createLapRun(track, line, factor, throttle);
  while (!run.step());
  return run.record;
};
