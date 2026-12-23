// The field of v3 section 5: the player's car and the 11 rivals stepped in a fixed order every fixed step, then the
// contacts, then the tow, dirty air, overtake mode, progress and the race order. Car 0 is the player's, car i + 1 is
// rival i. Nothing here allocates per step; numbers cross calls in objects and typed arrays (sim/vehicle.ts).
import type { ICarSnapshot, IFieldState, IRivalInfo, IRivalState, ITrack } from '../contracts';
import { CAR_LENGTH, createContactSolver, type IContacts } from './contact';
import type { ILine, ILinePoint } from './line';
import { RPM_IDLE } from './gearbox';
import { createPaceDirector } from './pace';
import { buildRivalTables, createRivalDriver, seeded, type IClock, type IRivalDriver, type IRivalTables, type ITraffic } from './rival';
import { createCarState, createVehicle, type IPedals, type IVehicle, type IVehicleSpec } from './vehicle';

export const PLAYER = 0;
// Each rival's base share of the corner limit; the pace director (sim/pace.ts) scales it every step so the visitor
// catches a car every few seconds and the leader on the final straight.
const FACTOR_FRONT = 0.76; // rival 0, on pole
const FACTOR_BACK = 0.72; // rival 10, directly ahead of the player
const RIVAL_POWER = 0.9;
export const DUEL_RIVAL = 0; // rival index of the pole car, the duel of the finale (v3 section 3a)
export const DUEL = DUEL_RIVAL + 1; // its car id
const DUEL_POWER = 0.92;
export const AUTODRIVE_FACTOR = 0.95;
const TEAM_EDGE = 1.02; // the player's team mate is this much quicker than the rest, as the player's own car
/** Numbers per car in a field snapshot: s, d, speed, vd, energy, distance, tow, gear, yaw off the road's heading. */
export const SNAPSHOT_PER_CAR = 9;
const AUTODRIVE_REACTION_S = 0.2;
const REACTION_MIN_S = 0.18;
const REACTION_SPAN_S = 0.14;
const TOW_NEAR = 3; // bumper gaps, m: no tow this close, full from 8, falling from 15 to nothing at 45
const TOW_FULL = 8;
const TOW_FAR = 45;
const TOW_FADE = 30;
const TOW_LANE = 1.6;
const TOW_EASE = 6; // per second
const DIRTY_M = 20;
const DIRTY_K = 0.004; // 1/m: dirty air costs grip only in a corner
const DETECT_S = 1.0;
const OVERTAKE_ENERGY = 0.15; // the player's one off top up when overtake mode arms
const MOVED_STEPS = 60; // 0.5 s of fixed steps: the window contact fault looks back over
const COOL_FACTOR = 0.6;
const COOL_CAP = 160 / 3.6;
const SEEK_LEAD_M = 18; // the first rival placed ahead of a seek
const SEEK_GAP_M = 14;
const SEEK_D = 2;
const FINISHED_KEY = 1e9; // finished cars order by finish time, ahead of every car still running

export interface IField {
  readonly state: IFieldState;
  readonly cars: readonly IRivalState[]; // 12 by car id; cars[0] is the player's, its index is -1
  readonly vehicles: readonly IVehicle[];
  readonly drivers: readonly IRivalDriver[]; // drivers[0] is Autodrive
  readonly traffic: ITraffic;
  readonly tables: IRivalTables;
  readonly clock: IClock;
  readonly contacts: IContacts;
  readonly progress: Float64Array; // by car id, metres of race distance from the start line
  readonly finishS: Float64Array; // by car id, seconds from lights out, NaN until the line
  laps: number; // of the race; set before grid()
  /** Every car on its grid slot, the drivers reset with this race's seed. */
  grid(seed: number): void;
  /** Tests: the player's car at s on the line at speed, the rivals ahead in grid order at the same speed. */
  seek(s: number, lineD: number, speed: number): void;
  /** Rivals take part, or the player's car drives alone. */
  setEnabled(on: boolean): void;
  /** The player's car parked after the flag: the rivals no longer see it. */
  park(): void;
  /** One fixed step: the player's car on its pedals, every rival on its driver, then contacts, tow and order. */
  step(player: Readonly<IPedals>, dt: number): void;
  /** Every car's state and the race clock into out from at (SNAPSHOT_PER_CAR a car, then the clock). */
  capture(out: Float64Array, at: number): void;
  /** Cars back where a capture left them; full also restores charge, tow and the clock and lets the drivers plan again. */
  restore(from: Float64Array, at: number, full: boolean): void;
}

export const createField = (track: ITrack, line: ILine, info: readonly IRivalInfo[], playerTeam: string): IField => {
  const { length, tables: trackTables } = track;
  const half = length / 2;
  const rivals = info.length;
  const count = rivals + 1;
  const cars: IRivalState[] = Array.from({ length: count }, (_, id) =>
    Object.assign(createCarState(), { index: id - 1, place: id === PLAYER ? count : id, progress: 0, finished: false, finishMs: NaN, passed: false }),
  );
  const edge = (id: number) => (id !== PLAYER && info[id - 1].team === playerTeam ? TEAM_EDGE : 1);
  const spec = (id: number): IVehicleSpec => {
    if (id === PLAYER) return { power: 1, drag: 1 };
    return { power: (id === DUEL ? DUEL_POWER : RIVAL_POWER) * edge(id), drag: 1 };
  };
  const vehicles = cars.map((car, id) => createVehicle(track, spec(id), car));
  const traffic: ITraffic = { cars, active: new Uint8Array(count).fill(1), offset: new Float32Array(count), aim: new Float32Array(count), player: PLAYER, steered: false };
  const lp: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const clock: IClock = { raceS: 0 };
  const tables = buildRivalTables(track, line);
  const drivers = vehicles.map((vehicle, id) => createRivalDriver(track, line, tables, vehicle, traffic, clock, id));
  const baseFactor = Float64Array.from({ length: count }, (_, id) =>
    id === PLAYER ? AUTODRIVE_FACTOR : (FACTOR_FRONT - ((FACTOR_FRONT - FACTOR_BACK) * (id - 1)) / Math.max(1, rivals - 1)) * edge(id),
  );
  const pace = createPaceDirector(track, line, cars, drivers, traffic, baseFactor, PLAYER);
  drivers[PLAYER].defends = false;
  drivers[PLAYER].eager = true;
  if (count > DUEL) drivers[DUEL].duel = true;
  const solver = createContactSolver(length, vehicles);
  const progress = new Float64Array(count);
  const lastProgress = new Float64Array(count);
  const startAt = new Float64Array(count); // progress at distance 0
  const finishS = new Float64Array(count).fill(NaN);
  const key = new Float64Array(count);
  const order = Uint8Array.from({ length: count }, (_, id) => (id + 1) % count); // grid order: pole first, the player last
  // each car's steering targets over the last 0.5 s, across the road and from the line
  const ringD = new Float32Array(count * MOVED_STEPS);
  const ringLane = new Float32Array(count * MOVED_STEPS);
  const moved = new Float32Array(count);
  const detect = track.straights.flatMap((straight, k) => (straight.overtake ? [k] : []));
  const detectFrom = Float64Array.from(detect, (k) => track.straights[k].from);
  const crossS = new Float64Array(count * Math.max(1, detect.length)).fill(NaN);
  const armed = new Int8Array(count).fill(-1);
  const cursor = { at: 0, enabled: true };
  const state: IFieldState = {
    info,
    rivals: cars.slice(1),
    prev: vehicles.slice(1).map((vehicle): ICarSnapshot => vehicle.prev),
    order,
    playerProgress: 0,
    enabled: true,
  };

  const resetRace = () => {
    finishS.fill(NaN);
    crossS.fill(NaN);
    armed.fill(-1);
    clock.raceS = 0;
    cursor.at = 0;
    for (let id = 0; id < count; id++) {
      const car = cars[id];
      car.finished = false;
      car.finishMs = NaN;
      car.passed = false;
      car.distance = 0;
      drivers[id].factor = baseFactor[id];
      ringD.fill(car.d, id * MOVED_STEPS, (id + 1) * MOVED_STEPS);
      ringLane.fill(traffic.offset[id], id * MOVED_STEPS, (id + 1) * MOVED_STEPS);
      traffic.aim[id] = traffic.offset[id];
      moved[id] = 0;
      traffic.active[id] = id === PLAYER || cursor.enabled ? 1 : 0;
    }
  };

  /** Race order by progress, finished cars by finish time ahead of the rest; an insertion sort, as order barely moves. */
  const sort = () => {
    for (let id = 0; id < count; id++) {
      key[id] = Number.isNaN(finishS[id]) ? progress[id] : FINISHED_KEY - finishS[id];
      if (traffic.active[id] === 0 && id !== PLAYER) key[id] = -FINISHED_KEY - id;
    }
    for (let i = 1; i < count; i++) {
      const id = order[i];
      let j = i - 1;
      while (j >= 0 && key[order[j]] < key[id]) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = id;
    }
    for (let p = 0; p < count; p++) cars[order[p]].place = p + 1;
  };

  /** The line's d under car id, into lp. */
  const lineAt = (id: number) => {
    lp.s = cars[id].s;
    line.sample(lp);
  };

  /** Every car's lane after the contacts moved them: d less the line's d where it is. */
  const lanes = () => {
    for (let id = 0; id < count; id++) {
      lineAt(id);
      traffic.offset[id] = cars[id].d - lp.d;
    }
  };

  /** Slipstream and dirty air from the nearest car ahead in the same lane. */
  const air = (id: number, dt: number) => {
    const car = cars[id];
    let gap = Infinity;
    for (let other = 0; other < count; other++) {
      if (other === id || traffic.active[other] === 0) continue;
      let g = cars[other].s - car.s;
      if (g > half) g -= length;
      else if (g < -half) g += length;
      if (g > 0 && g < gap && Math.abs(traffic.offset[other] - traffic.offset[id]) < TOW_LANE) gap = g;
    }
    const bumper = gap - CAR_LENGTH;
    const want = Math.min(1, Math.max(0, (bumper - TOW_NEAR) / (TOW_FULL - TOW_NEAR))) * Math.min(1, Math.max(0, (TOW_FAR - bumper) / TOW_FADE));
    car.tow01 += (want - car.tow01) * Math.min(1, TOW_EASE * dt);
    const cell = Math.min(trackTables.count - 1, Math.floor(car.s));
    const cornering = Math.abs(trackTables.curvature[cell]) > DIRTY_K ? 1 : 0;
    vehicles[id].air.dirty = cornering * Math.max(0, 1 - bumper / DIRTY_M);
  };

  /** Overtake mode (v3 section 5): crossing a detection point within 1 s of the car ahead arms it to the straight's end. */
  const overtake = (id: number) => {
    const car = cars[id];
    const cell = Math.min(trackTables.count - 1, Math.floor(car.s));
    if (armed[id] >= 0 && (trackTables.straight[cell] === 0 || tables.straightAt[cell] !== armed[id])) {
      armed[id] = -1;
      car.overtakeMode = false;
    }
    const before = vehicles[id].prev.s;
    for (let k = 0; k < detect.length; k++) {
      let a = before - detectFrom[k];
      if (a > half) a -= length;
      else if (a < -half) a += length;
      let b = car.s - detectFrom[k];
      if (b > half) b -= length;
      else if (b < -half) b += length;
      if (a >= 0 || b < 0) continue;
      crossS[id * detect.length + k] = clock.raceS;
      const place = car.place - 1;
      if (place === 0) continue;
      const ahead = order[place - 1];
      const then = crossS[ahead * detect.length + k];
      if (clock.raceS - then > DETECT_S || Number.isNaN(then)) continue;
      armed[id] = detect[k];
      car.overtakeMode = true;
      if (id === PLAYER) car.energy01 = Math.min(1, car.energy01 + OVERTAKE_ENERGY);
    }
  };

  /** The line crossed after the last lap: the finish time inside the step, and the cool down for a rival. */
  const finish = (id: number, dt: number) => {
    const car = cars[id];
    const after = progress[id];
    const line = length * field.laps;
    if (!Number.isNaN(finishS[id]) || after < line) return;
    finishS[id] = clock.raceS - (dt * (after - line)) / Math.max(1e-6, after - lastProgress[id]);
    car.finished = true;
    car.finishMs = finishS[id] * 1000;
    if (id === PLAYER) return;
    drivers[id].factor = COOL_FACTOR;
    drivers[id].cap = COOL_CAP;
    drivers[id].push = 1;
    drivers[id].giveWay = false;
  };

  const field: IField = {
    laps: 1,
    state,
    cars,
    vehicles,
    drivers,
    traffic,
    tables,
    clock,
    contacts: solver.contacts,
    progress,
    finishS,
    grid(seed) {
      const random = seeded(seed);
      for (let id = 0; id < count; id++) {
        const slot = id === PLAYER ? rivals : id - 1; // the player starts last, on pole when alone
        vehicles[id].place(track.grid[slot], track.gridD[slot], 0);
        cars[id].gear = 0;
        cars[id].rpm = RPM_IDLE;
        startAt[id] = track.delta(0, track.grid[slot]);
        progress[id] = startAt[id];
        cars[id].progress = progress[id];
        const reaction = id === PLAYER ? AUTODRIVE_REACTION_S : REACTION_MIN_S + REACTION_SPAN_S * random();
        drivers[id].reset((Math.imul(seed, 16807) + id) >>> 0, reaction);
      }
      lanes();
      resetRace();
      pace.reset(startAt, field.laps);
      for (let p = 0; p < count; p++) order[p] = (p + 1) % count;
      sort();
      state.playerProgress = progress[PLAYER];
    },
    seek(s, lineD, speed) {
      vehicles[PLAYER].place(s, lineD, speed);
      startAt[PLAYER] = s;
      for (let id = 1; id < count; id++) {
        const at = s + SEEK_LEAD_M + SEEK_GAP_M * (count - 1 - id);
        vehicles[id].place(at, (id % 2 === 0 ? 1 : -1) * SEEK_D, speed);
        startAt[id] = at;
      }
      lanes();
      resetRace();
      for (let id = 0; id < count; id++) {
        progress[id] = startAt[id];
        cars[id].progress = progress[id];
        drivers[id].reset(id + 1, 0);
      }
      pace.reset(startAt, field.laps);
      sort();
      state.playerProgress = progress[PLAYER];
    },
    setEnabled(on) {
      cursor.enabled = on;
      state.enabled = on;
      for (let id = 1; id < count; id++) traffic.active[id] = on ? 1 : 0;
      sort();
    },
    park() {
      traffic.active[PLAYER] = 0;
      cars[PLAYER].overtakeMode = false;
      cars[PLAYER].tow01 = 0;
    },
    step(player, dt) {
      clock.raceS += dt;
      cursor.at = (cursor.at + 1) % MOVED_STEPS;
      traffic.steered = player.steered !== false;
      if (cursor.enabled) pace.step(order, progress, finishS, dt);
      for (let id = 0; id < count; id++) {
        if (id !== PLAYER && traffic.active[id] === 0) continue;
        const pedals = id === PLAYER ? player : drivers[id].drive(dt);
        vehicles[id].step(pedals, dt);
        if (id !== PLAYER) cars[id].charge = pedals.throttle;
        // moving over is a target that crossed the road and left its lane alike: riding a line across the road is
        // not, and nor is holding still while the line swings away; the shift both agree on counts
        lineAt(id);
        const slot = id * MOVED_STEPS + cursor.at;
        const acrossRoad = pedals.target - ringD[slot];
        const acrossLane = pedals.target - lp.d - ringLane[slot];
        moved[id] = Math.max(0, Math.min(acrossRoad, acrossLane)) + Math.min(0, Math.max(acrossRoad, acrossLane));
        ringD[slot] = pedals.target;
        ringLane[slot] = pedals.target - lp.d;
        traffic.aim[id] = ringLane[slot];
      }
      solver.resolve(traffic.active, moved);
      lanes();
      for (let id = 0; id < count; id++) {
        if (id !== PLAYER && traffic.active[id] === 0) continue;
        lastProgress[id] = progress[id];
        progress[id] = startAt[id] + cars[id].distance;
        cars[id].progress = progress[id];
        if (traffic.active[id] === 1) air(id, dt);
        finish(id, dt);
      }
      sort();
      for (let id = 0; id < count; id++) if (traffic.active[id] === 1) overtake(id);
      state.playerProgress = progress[PLAYER];
    },
    capture(out, at) {
      for (let id = 0; id < count; id++) {
        const car = cars[id];
        const k = at + id * SNAPSHOT_PER_CAR;
        out[k] = car.s;
        out[k + 1] = car.d;
        out[k + 2] = car.speed;
        out[k + 3] = car.vd;
        out[k + 4] = car.energy01;
        out[k + 5] = car.distance;
        out[k + 6] = car.tow01;
        out[k + 7] = car.gear;
        const off = car.yaw - trackTables.heading[Math.min(trackTables.count - 1, Math.floor(car.s))];
        out[k + 8] = off - 2 * Math.PI * Math.round(off / (2 * Math.PI));
      }
      out[at + count * SNAPSHOT_PER_CAR] = clock.raceS;
    },
    restore(from, at, full) {
      for (let id = 0; id < count; id++) {
        const car = cars[id];
        const k = at + id * SNAPSHOT_PER_CAR;
        vehicles[id].place(from[k], from[k + 1], from[k + 2]);
        car.distance = from[k + 5];
        progress[id] = startAt[id] + car.distance;
        lastProgress[id] = progress[id];
        car.progress = progress[id];
        if (!full) {
          vehicles[id].turn(from[k + 8]);
          continue;
        }
        car.vd = from[k + 3];
        car.energy01 = from[k + 4];
        car.tow01 = from[k + 6];
        car.gear = from[k + 7];
        drivers[id].reset((Math.imul(id + 1, 40503) + Math.round(from[k] * 10)) >>> 0, 0);
      }
      if (full) {
        clock.raceS = from[at + count * SNAPSHOT_PER_CAR];
        armed.fill(-1);
        crossS.fill(NaN);
      }
      lanes();
      sort();
      state.playerProgress = progress[PLAYER];
    },
  };
  return field;
};
