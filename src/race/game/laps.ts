// The lap clock and the ghost (both games count laps; where the player drives alone the best lap of the device drives
// along as a ghost). A lap is kept as the time at every GHOST_STEP_M metres and where across the road the car was, which
// is enough to draw it, and to say at any point of the lap how far ahead or behind the player is. A first visitor
// chases a lap the autopilot drives, so there is always something to beat.
import type { IGhostLap, IGhostPose, IRivalState, ITrack, TAssistMode, TVenueId, TWeather } from '../contracts';
import { Vector3 } from 'three';
import { createAutopilot } from '../sim/autopilot';
import type { ILine } from '../sim/line';
import { createVehicle } from '../sim/vehicle';

export const GHOST_STEP_M = 4;
const KEY = 'race:ghost:v1';
// the autopilot's share of each corner, by driving mode: a lap most people run close to and then beat
const SEED_FACTOR: Readonly<Record<TAssistMode, number>> = { assisted: 0.97, pro: 0.7, real: 0.7 };
const STEP = 1 / 120;
const SEED_LIMIT_S = 240;

/** A lap from the grid and one at full speed over the line are different laps, and so are wet and dry, and each driving mode's. */
export type TLapKind = `${TAssistMode}-${TWeather}-${'standing' | 'flying'}`;

const read = (venue: TVenueId): Partial<Record<TLapKind, IGhostLap>> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(`${KEY}:${venue}`) ?? '{}');
    return value && typeof value === 'object' ? (value as Partial<Record<TLapKind, IGhostLap>>) : {};
  } catch {
    return {};
  }
};
const write = (venue: TVenueId, laps: Partial<Record<TLapKind, IGhostLap>>) => {
  try {
    localStorage.setItem(`${KEY}:${venue}`, JSON.stringify(laps));
  } catch {
    // storage full or blocked: the ghost lives for this visit only
  }
};
const sound = (lap: IGhostLap | undefined, count: number): lap is IGhostLap => !!lap && Array.isArray(lap.t) && lap.t.length === count && lap.d?.length === count && lap.ms > 0;

export interface ILapClock {
  readonly pose: IGhostPose;
  lap: number; // 1 based
  lapS: number;
  bestS: number; // of this race, NaN before a whole lap
  /** Seconds the player is behind (positive) the lap being chased at this point, NaN without one. */
  delta: number;
  readonly hasGhost: boolean;
  reset(weather: TWeather, laps: number, assist: TAssistMode): void;
  /** The driving mode changed on the way to one with more help: laps from here on count as that mode's. */
  helped(assist: TAssistMode): void;
  /** One running step, after the field moved. Returns the lap just completed with its time, or null. */
  step(raceS: number, dt: number): { readonly lap: number; readonly s: number; readonly record: boolean } | null;
  /** Not the visitor's own driving from here on (Autodrive, a test's seek): this race sets no records. */
  aided(): void;
  /** A rewind moved the car and the clock back. */
  rewind(raceS: number): void;
  clear(): void;
}

/** The autopilot's lap from the grid, driven in a few milliseconds without drawing. */
const seedLap = (track: ITrack, line: ILine, count: number, flying: boolean, assist: TAssistMode): IGhostLap => {
  const vehicle = createVehicle(track, { power: 1, drag: 1 });
  const pilot = createAutopilot(track, line, vehicle);
  pilot.factor = SEED_FACTOR[assist];
  const start = track.delta(0, track.grid[0]);
  vehicle.place(track.grid[0], track.gridD[0], flying ? 60 : 0);
  const t = new Array<number>(count).fill(0);
  const d = new Array<number>(count).fill(track.gridD[0]);
  let clock = 0;
  let k = 0;
  while (clock < SEED_LIMIT_S) {
    vehicle.step(pilot.drive(), STEP);
    clock += STEP;
    const at = start + vehicle.car.distance;
    if (flying && at < 0) clock = 0;
    while (k < count && at >= k * GHOST_STEP_M) {
      t[k] = Math.round(clock * 1000) / 1000;
      d[k] = Math.round(vehicle.car.d * 100) / 100;
      k++;
    }
    if (at >= track.length) break;
  }
  for (; k < count; k++) {
    t[k] = clock;
    d[k] = vehicle.car.d;
  }
  return { ms: clock * 1000, t, d };
};

export const createLapClock = (track: ITrack, line: ILine, car: Readonly<IRivalState>, venue: TVenueId, chase: boolean): ILapClock => {
  const count = Math.ceil(track.length / GHOST_STEP_M);
  const saved = read(venue);
  const t = new Float32Array(count);
  const d = new Float32Array(count);
  const done = { lap: 0, s: 0, record: false };
  const starts = new Float64Array(8); // race time each lap began at, by lap
  const state = { began: 0, at: 0, weather: 'dry' as TWeather, assist: 'assisted' as TAssistMode, laps: 1, driven: true, aided: false };
  let ghost: IGhostLap | null = null;

  const kind = (lap: number): TLapKind => `${state.assist}-${state.weather}-${lap === 1 ? 'standing' : 'flying'}`;
  const chaseLap = (lap: number) => {
    if (!chase) return;
    const own = saved[kind(lap)];
    ghost = sound(own, count) ? own : (saved[kind(lap)] = seedLap(track, line, count, lap > 1, state.assist));
  };
  /** The ghost's time at metre m of the lap. */
  const timeAt = (lap: IGhostLap, m: number) => {
    const x = Math.min(count - 1.001, Math.max(0, m / GHOST_STEP_M));
    const k = Math.floor(x);
    return lap.t[k] + (lap.t[k + 1] - lap.t[k]) * (x - k);
  };

  const place = () => {
    const { pose } = clock;
    pose.visible = false;
    if (!ghost) return;
    const lapS = clock.lapS;
    while (state.at > 0 && ghost.t[state.at] > lapS) state.at--;
    while (state.at < count - 2 && ghost.t[state.at + 1] <= lapS) state.at++;
    const k = state.at;
    const span = ghost.t[k + 1] - ghost.t[k];
    const f = span > 0 ? Math.min(1, Math.max(0, (lapS - ghost.t[k]) / span)) : 0;
    const m = (k + f) * GHOST_STEP_M;
    if (k >= count - 2 && f >= 1) return; // home already
    const across = ghost.d[k] + (ghost.d[k + 1] - ghost.d[k]) * f;
    track.toWorld(track.wrap(m), across, pose.position);
    const { heading } = track.tables;
    pose.heading = heading[Math.min(track.tables.count - 1, Math.floor(track.wrap(m)))] + Math.atan2(ghost.d[k + 1] - ghost.d[k], GHOST_STEP_M);
    pose.gap = m - (car.progress - (clock.lap - 1) * track.length);
    pose.visible = true;
  };

  const clock: ILapClock = {
    pose: { visible: false, position: new Vector3(), heading: 0, gap: 0 },
    lap: 1,
    lapS: 0,
    bestS: NaN,
    delta: NaN,
    get hasGhost() {
      return ghost !== null;
    },
    reset(weather, laps, assist) {
      state.weather = weather;
      state.assist = assist;
      state.laps = laps;
      state.began = 0;
      state.at = 0;
      state.driven = true;
      state.aided = false;
      clock.lap = 1;
      clock.lapS = 0;
      clock.bestS = NaN;
      clock.delta = NaN;
      ghost = null;
      chaseLap(1);
      place();
    },
    step(raceS, dt) {
      clock.lapS = raceS - state.began;
      const along = car.progress - (clock.lap - 1) * track.length;
      const k = Math.floor(along / GHOST_STEP_M);
      if (k >= 0 && k < count) {
        t[k] = clock.lapS;
        d[k] = car.d;
      }
      clock.delta = ghost && along > 0 ? clock.lapS - timeAt(ghost, along) : NaN;
      if (along < track.length || clock.lap > state.laps) {
        place();
        return null;
      }
      // the moment inside the step the line was crossed
      const lapS = clock.lapS - Math.min(dt, (along - track.length) / Math.max(1, car.speed));
      const own = saved[kind(clock.lap)];
      const before = sound(own, count) ? own.ms : Infinity;
      done.lap = clock.lap;
      done.s = lapS;
      done.record = state.driven && lapS * 1000 < before;
      if (done.record) {
        // cells the car crossed between two steps take their neighbour's time
        for (let i = 1; i < count; i++) if (t[i] < t[i - 1]) t[i] = t[i - 1];
        saved[kind(clock.lap)] = {
          ms: lapS * 1000,
          t: Array.from(t, (x) => Math.round(x * 1000) / 1000),
          d: Array.from(d, (x) => Math.round(x * 100) / 100),
        };
        write(venue, saved);
      }
      if (!(clock.bestS <= lapS)) clock.bestS = lapS;
      if (clock.lap < state.laps) {
        state.began += lapS;
        clock.lap++;
        starts[clock.lap] = state.began;
        state.driven = !state.aided;
        clock.lapS = raceS - state.began;
        state.at = 0;
        chaseLap(clock.lap);
      }
      place();
      return done;
    },
    helped(assist) {
      state.assist = assist;
    },
    aided() {
      state.aided = true;
      state.driven = false;
    },
    rewind(raceS) {
      while (clock.lap > 1 && raceS < state.began) {
        // back over the line: the lap before it runs again, but no longer as one whole drive
        clock.lap--;
        state.began = clock.lap > 1 ? starts[clock.lap] : 0;
        state.driven = false;
      }
      clock.lapS = raceS - state.began;
      state.at = 0;
      place();
    },
    clear() {
      for (const key of Object.keys(saved) as TLapKind[]) delete saved[key];
      try {
        localStorage.removeItem(`${KEY}:${venue}`);
      } catch {
        // nothing was saved
      }
    },
  };
  return clock;
};
