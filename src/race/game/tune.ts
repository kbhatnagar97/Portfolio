// The ?tune printout of gdd 5.10, measured on the real simulation: the reference lap, apex speeds, the held button laps
// of Cruise and Assisted through the real driver, Pro pace, the casual battery against Bronze, and the chip spacing.
import type { IInputFrame, ITrack, TAssistMode } from '../contracts';
import { spacingReport } from '../content/check';
import { createReservoirs, type IReservoirs } from '../input/reservoir';
import { createDriver } from '../sim/driver';
import { driveLap, STEP_S } from '../sim/lap';
import type { ILine } from '../sim/line';
import { createVehicle } from '../sim/vehicle';
import { medalThresholds } from './medals';

const REFERENCE_RANGE = [72, 80] as const;
const APEX_TOLERANCE = 0.1;
const CRUISE_RANGE = [1.15, 1.18] as const;
const ASSISTED_RANGE = [1.01, 1.03] as const;
const SILVER_MARGIN_S = 1;
const PRO_PACE = 1.03;
const CASUAL_INTERVALS = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3];
const CASUAL_NOTCH_PX = 100;
const CASUAL_JITTER = 0.6; // ±30 percent
const CASUAL_SEED = 1000;
const CASUAL_BRONZE = 7;
const GIVE_UP_S = 400;

export interface ITuneRow {
  readonly target: string;
  readonly value: string;
  readonly want: string;
  readonly ok: boolean;
}

/** One lap through the real driver with the mouse centred; feed applies one step of input to the reservoirs. */
const visit = (track: ITrack, line: ILine, mode: TAssistMode, pointerLive: boolean, feed: (reservoirs: IReservoirs, t: number) => void) => {
  const vehicle = createVehicle(track);
  const driver = createDriver(track, line, vehicle);
  const reservoirs = createReservoirs();
  const frame: IInputFrame = {
    charge: 0,
    brake: 0,
    steerU: 0,
    steerAxis: 0,
    pointerLive,
    touchLive: false,
    touchU: 0,
    nudgeU: 0,
    push: false,
    forward: false,
    steerTouched: false,
    source: 'wheel',
  };
  vehicle.place(0, line.sample({ s: 0, d: 0, slope: 0, bend: 0 }).d, 0);
  driver.mode = mode;
  driver.reset();
  let t = 0;
  while (vehicle.car.distance < track.length && t < GIVE_UP_S) {
    feed(reservoirs, t);
    frame.charge = reservoirs.charge;
    frame.brake = reservoirs.brake;
    frame.push = reservoirs.push;
    vehicle.step(driver.drive(frame, 1, STEP_S), STEP_S);
    t += STEP_S;
  }
  return t;
};

/** The mouse button held all lap: the throttle reservoir at full, as a press feeds it (gdd 4.3). */
const held = (reservoirs: IReservoirs) => reservoirs.step(STEP_S, 1, 0.25, 0, 0.1);

/** gdd 5.10: a 100 px notch every interval, jittered from a fixed seed so every run is the same. */
const casual = (interval: number, seed: number) => {
  let state = seed;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  let next = 0;
  return (reservoirs: IReservoirs, t: number) => {
    if (t >= next) {
      reservoirs.wheel(CASUAL_NOTCH_PX, true, false);
      next = t + interval * (1 + CASUAL_JITTER * (random() - 0.5));
    }
    reservoirs.step(STEP_S, 0, 0, 0, 0);
  };
};

const inside = (x: number, range: readonly [number, number]) => x >= range[0] && x <= range[1];

/** Every target of gdd 5.10, measured; takes about a second. */
export const measureTuning = (track: ITrack, line: ILine): ITuneRow[] => {
  const reference = driveLap(track, line, 1, 1);
  const T = reference.timeS;
  const [bronzeMs, silverMs] = medalThresholds(T * 1000);
  const rows: ITuneRow[] = [
    {
      target: 'Reference lap, standing start',
      value: `${T.toFixed(2)} s (sectors ${Array.from(reference.sectorsS, (s) => s.toFixed(2)).join(', ')})`,
      want: `${REFERENCE_RANGE[0]} to ${REFERENCE_RANGE[1]} s`,
      ok: inside(T, REFERENCE_RANGE),
    },
  ];
  const n = track.tables.count;
  for (const corner of track.corners) {
    if (corner.apexS === null || corner.apexKmh === null) continue;
    // the slowest metre of the corner's zone; an ungraded zone is clipped by its neighbours and may miss the apex
    let slowest = Infinity;
    const from = Math.floor(Math.min(corner.zoneFrom, corner.apexS));
    const to = Math.ceil(Math.max(corner.zoneTo, corner.apexS));
    for (let s = from; s <= to; s++) slowest = Math.min(slowest, reference.speedAt[(s + n) % n]);
    const kmh = slowest * 3.6;
    rows.push({
      target: `Apex speed, ${corner.label}`,
      value: `${kmh.toFixed(0)} km/h (${((kmh / corner.apexKmh - 1) * 100).toFixed(0)}%)`,
      want: `${corner.apexKmh} km/h ±10%`,
      ok: Math.abs(kmh / corner.apexKmh - 1) <= APEX_TOLERANCE,
    });
  }
  const cruise = visit(track, line, 'cruise', false, held);
  rows.push({
    target: 'Cruise, button held, on the line',
    value: `${cruise.toFixed(2)} s, ratio ${(cruise / T).toFixed(3)}, Silver ${(silverMs / 1000).toFixed(0)} s`,
    want: `ratio ${CRUISE_RANGE[0]} to ${CRUISE_RANGE[1]}, Silver more than 1 s away`,
    ok: inside(cruise / T, CRUISE_RANGE) && cruise - silverMs / 1000 > SILVER_MARGIN_S,
  });
  const assisted = visit(track, line, 'assisted', false, held);
  rows.push({
    target: 'Assisted, button held, on the line',
    value: `${assisted.toFixed(2)} s, ratio ${(assisted / T).toFixed(3)}`,
    want: `ratio ${ASSISTED_RANGE[0]} to ${ASSISTED_RANGE[1]}`,
    ok: inside(assisted / T, ASSISTED_RANGE),
  });
  const pro = driveLap(track, line, PRO_PACE, 1).timeS;
  rows.push({ target: 'Pro, expert (autopilot at 1.03)', value: `${pro.toFixed(2)} s, ratio ${(pro / T).toFixed(3)}`, want: 'T_A or faster', ok: pro <= T });
  const casualLaps = CASUAL_INTERVALS.map((interval, i) => visit(track, line, 'cruise', true, casual(interval, CASUAL_SEED + i)));
  const bronzes = casualLaps.filter((t) => t <= bronzeMs / 1000).length;
  rows.push({
    target: 'Casual battery, Cruise',
    value: `${bronzes} of 10 Bronze (${(bronzeMs / 1000).toFixed(0)} s): ${casualLaps.map((t) => t.toFixed(1)).join(', ')}`,
    want: `at least ${CASUAL_BRONZE} of 10`,
    ok: bronzes >= CASUAL_BRONZE,
  });
  const spacing = spacingReport(track, line);
  rows.push({
    target: 'Chip spacing (gdd 9.2)',
    value: spacing.rows.join('; '),
    want: 'every rule holds',
    ok: spacing.problems.length === 0,
  });
  return rows;
};

export const printTuning = (rows: readonly ITuneRow[]) => {
  console.info(`[race] ?tune: ${rows.filter((row) => row.ok).length} of ${rows.length} targets of gdd 5.10 met`);
  console.table(rows.map((row) => ({ target: row.target, value: row.value, want: row.want, ok: row.ok ? 'yes' : 'NO' })));
};
