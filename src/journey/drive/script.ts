// The journey lap's race: where the visitor's car and four rivals are at a point of the scroll. The visitor starts at the
// back of the grid and the rivals give way one at a time (off the line, into turn 5, after the Sphere, then the lead on
// the Strip), so every visitor wins. Everything follows the drive model's progress and lane, forward and back; this
// only places the cars and tells the world about the moments it crosses. frame never allocates.
import { Euler, MathUtils } from 'three';
import { FRONT_AXLE, MAX_ROAD_WHEEL, REAR_AXLE, WHEELBASE } from '../../race/car/spec';
import type { ICarState, IFieldState, IRivalInfo, IRivalState, ITrack } from '../../race/contracts';
import { emitMoment, type TMomentKind } from '../../race/game/moments';
import { createCarState, createTrackSample } from '../../race/sim/vehicle';
import { PLAN, type IRivalPlan } from './plan';
import type { ITimeline } from './timeline';

const { clamp, smoothstep, smootherstep } = MathUtils;
const TAU = Math.PI * 2;

/** The drive model's lanes, as metres across the road. */
export const LANE_M = 3.2;

const BLEND_T = 3; // race seconds: every car launches from its own box, then holds a timed gap
const SETTLE_P = 0.12; // the lap share by which the rivals ahead have spread to their waiting gaps
const APPROACH = 0.45; // seconds ahead as a pass begins
const BEHIND = 0.45; // seconds behind as it ends
const DRIFT = 0.04; // seconds a passed rival loses every second after
const GRID_BLEND_M = 30; // the visitor's car leaves its box for its lane over this many metres
const RIVAL_BLEND_M = 60;
const NEAR_M = 16; // a rival this close gives the visitor's car room
const CLEAR_M = 7; // closer than this the rival keeps its side: switching would cross the visitor's car
const YIELD_D = 3.6;
const ALONGSIDE_M = 6; // a car's length and a little: closer than this, the two cars overlap lengthwise
const SIDE_GAP_M = 2.6; // centre to centre across: a car's width and a clear gap
// a near miss: the visitor steers this far off the middle toward a rival alongside, which then holds the gap. It
// shakes the camera a little and throws a few sparks off that flank, as a light touch would
const NEAR_MISS = { off: 1.6, trauma: 0.55, sparks: 6 };
const TRAUMA_DECAY = 1.2; // per second, as in the game's simulation
const EDGE_MARGIN = 1.3;
const LINE_OMEGA = 3.2; // the rivals' sideways spring
const STEER_OMEGA = 5; // the visitor's lane changes are calm, about a second at speed, as a real car's would be
// sideways springs stiffen with speed, so a lane change takes the same stretch of road at any pace and none standing
const PATH_M = 6;
const MAX_SLIDE = 0.2; // radians the body turns off the road's heading
const PASSED_M = 7; // a pass counts once the rival is this far behind
const CUT_M = 80; // a frame that moves further is a jump through the page, not driving
const START_M = 0.5;
const SPEED_S = 0.12;
const ACCEL_S = 0.2;
const SIDEWAYS_S = 0.1;
const AERO_S = 0.25;
const MAX_SPEED = 95;
const GEAR_M_S = 11.5; // speed per gear, for the shift lights and paddles

export interface IRaceScript {
  readonly car: Readonly<ICarState>;
  readonly field: Readonly<IFieldState>;
  /** The visitor's metres from the grid box this frame. */
  readonly metres: number;
  /** This frame jumped through the page: cameras cut instead of following. */
  readonly cut: boolean;
  /** Places every car at drive progress p with the visitor's car in lane (-1 left to 1 right); dt is game seconds. */
  frame(progress: number, lane: number, dt: number): void;
  /** Back to the grid: every moment may play again. */
  reset(): void;
}

/** One car's motion between frames, for speed, acceleration and the sideways slide. */
interface IMotion {
  m: number;
  d: number;
  v: number;
  a: number;
  vd: number;
  aero: number;
}

/** Where a car steers across the road: metres and metres per second. */
interface ISteer {
  d: number;
  vd: number;
}

/** A critically damped spring toward target, solved exactly, so a long frame never overshoots. */
const steerToward = (steer: ISteer, target: number, omega: number, dt: number) => {
  const x = steer.d - target;
  const k = steer.vd + omega * x;
  const e = Math.exp(-omega * dt);
  steer.d = target + (x + k * dt) * e;
  steer.vd = (steer.vd - omega * k * dt) * e;
};

/** The rivals of PLAN from the venue's grid, front first, indexed for the field; the venue's own when a code is gone. */
export const lapRivals = (grid: readonly IRivalInfo[]): IRivalInfo[] =>
  PLAN.map((p, k) => ({ ...(grid.find((r) => r.code === p.code) ?? grid[k]), index: k }));

/** Seconds ahead of the visitor (negative behind) as [race time, gap] pairs; eased between, drifting back after. */
const gapKeys = (timeline: ITimeline, natural: number, plan: IRivalPlan, previousEnd: number) => {
  const at = (p: number) => timeline.time(p);
  const keys = [BLEND_T, natural];
  if (plan.park !== null) {
    keys.push(at(SETTLE_P), plan.park);
    if (at(previousEnd) > at(SETTLE_P)) keys.push(at(previousEnd), plan.park);
    keys.push(at(plan.pass[0]), Math.min(plan.park, APPROACH));
  }
  keys.push(at(plan.pass[1]), -BEHIND);
  return Float64Array.from(keys);
};

const gapAt = (keys: Float64Array, t: number) => {
  if (t <= keys[0]) return keys[1];
  for (let i = 2; i < keys.length; i += 2) {
    if (t <= keys[i]) return keys[i - 1] + (keys[i + 1] - keys[i - 1]) * smootherstep(t, keys[i - 2], keys[i]);
  }
  return keys[keys.length - 1] - DRIFT * (t - keys[keys.length - 2]);
};

/** celebrate lets the world's fireworks answer the race; onNearMiss runs once per rival the visitor's car brushes past. */
export const createRaceScript = (
  track: ITrack,
  timeline: ITimeline,
  info: readonly IRivalInfo[],
  celebrate: boolean,
  onNearMiss: () => void,
): IRaceScript => {
  const playerSlot = track.grid.length - 1;
  const startS = track.grid[playerSlot];
  const playerGridD = track.gridD[playerSlot];
  const lineM = timeline.finishM - track.length; // the visitor first crosses the line here, on the way to turn 1
  const sphere = track.landmarks.find((l) => l.id === 'sphere');
  const sphereM = sphere ? track.wrap(sphere.s - startS) : -1;
  const sample = createTrackSample();
  const euler = new Euler(0, 0, 0, 'YXZ');

  const rivalSlots = info.map((_, k) => playerSlot - info.length + k);
  const offsets = rivalSlots.map((slot) => track.wrap(track.grid[slot] - startS));
  const naturalSpeed = timeline.speed(BLEND_T);
  const keys = PLAN.map((plan, k) => gapKeys(timeline, offsets[k] / naturalSpeed, plan, k + 1 < PLAN.length ? PLAN[k + 1].pass[1] : 0));

  const car = createCarState();
  const rivals: IRivalState[] = info.map((_, index) => ({
    ...createCarState(),
    index,
    place: index + 1,
    progress: 0,
    finished: false,
    finishMs: Number.NaN,
    passed: false,
  }));
  const field: IFieldState = { info, rivals, prev: rivals, order: new Uint8Array(rivals.length + 1), playerProgress: 0, enabled: true };
  const motion = (): IMotion => ({ m: 0, d: 0, v: 0, a: 0, vd: 0, aero: 0 });
  const playerMotion = motion();
  const rivalMotion = rivals.map(motion);
  const playerSteer: ISteer = { d: 0, vd: 0 };
  const rivalSteer = rivals.map((): ISteer => ({ d: 0, vd: 0 }));
  const side = new Int8Array(rivals.length); // the side a close rival keeps, 0 when it is not close
  const rivalMetres = new Float64Array(rivals.length);
  const celebrated = new Uint8Array(rivals.length);
  const brushed = new Uint8Array(rivals.length);
  const marks = { start: false, sphere: false, finish: false };
  let metres = 0;
  let cut = false;

  const ease = (dt: number, seconds: number) => (dt > 0 ? 1 - Math.exp(-dt / seconds) : 1);

  /** Puts a car at m metres past the visitor's box and d across, with the motion a real car there would show. */
  const place = (state: ICarState, mo: IMotion, m: number, d: number, dt: number) => {
    const s = timeline.s(m);
    track.sample(s, sample);
    track.toWorld(s, d, state.position);
    const moved = cut ? 0 : m - mo.m;
    if (dt > 0 && !cut) {
      const v = mo.v + (clamp(moved / dt, -MAX_SPEED, MAX_SPEED) - mo.v) * ease(dt, SPEED_S);
      mo.a += ((v - mo.v) / dt - mo.a) * ease(dt, ACCEL_S);
      mo.v = v;
      mo.vd += ((d - mo.d) / dt - mo.vd) * ease(dt, SIDEWAYS_S);
    }
    mo.m = m;
    mo.d = d;
    const speed = Math.abs(mo.v);
    const i = Math.floor(s);
    mo.aero += ((track.tables.straight[i] && speed > 40 ? 1 : 0) - mo.aero) * ease(dt, AERO_S);
    const slide = clamp(Math.atan2(mo.vd, Math.max(speed, 6)), -MAX_SLIDE, MAX_SLIDE);
    state.yaw = sample.heading + slide;
    state.quaternion.setFromEuler(euler.set(Math.atan(sample.grade), state.yaw, 0));
    state.steer = clamp(Math.atan(WHEELBASE * sample.curvature) + 1.5 * slide, -MAX_ROAD_WHEEL, MAX_ROAD_WHEEL);
    state.s = s;
    state.d = d;
    state.speed = speed;
    state.vd = mo.vd;
    state.accelLong = mo.v >= 0 ? mo.a : -mo.a;
    state.accelLat = speed * speed * sample.curvature;
    for (let k = 0; k < 4; k++) {
      const turned = state.wheelSpin[k] + moved / (k < 2 ? FRONT_AXLE.radius : REAR_AXLE.radius);
      state.wheelSpin[k] = turned - TAU * Math.floor(turned / TAU);
    }
    state.gear = speed < 0.3 ? (m > START_M ? 1 : 0) : Math.min(8, 1 + Math.floor(speed / GEAR_M_S));
    state.rpm = state.gear === 0 ? 4000 : 7000 + 5000 * ((speed % GEAR_M_S) / GEAR_M_S);
    state.brake = clamp(-state.accelLong / 30, 0, 1);
    state.throttle = state.brake > 0 || speed < 0.3 ? 0 : 1;
    state.harvesting = state.brake > 0.2;
    state.aero01 = mo.aero;
    state.distance = m;
  };

  /** Steers toward target at a pace's stiffness; a jump through the page or a still frame lands there. */
  const steerAt = (steer: ISteer, target: number, speed: number, maxOmega: number, dt: number) => {
    if (cut || dt === 0) {
      steer.d = target;
      steer.vd = 0;
    } else steerToward(steer, target, Math.min(maxOmega, Math.abs(speed) / PATH_M), dt);
    return steer.d;
  };

  const moment = (kind: TMomentKind, car = -1) => {
    if (celebrate) emitMoment(kind, timeline.s(metres), car);
  };
  const crossed = (from: number, mark: number) => !cut && from < mark && metres >= mark;

  /** Race order by distance, the visitor as car 0 and rival k as k + 1: an insertion sort of a handful. */
  const sortField = () => {
    const { order } = field;
    for (let i = 0; i < order.length; i++) order[i] = i;
    const at = (id: number) => (id === 0 ? metres : rivalMetres[id - 1]);
    for (let i = 1; i < order.length; i++) {
      const id = order[i];
      let j = i - 1;
      while (j >= 0 && at(order[j]) < at(id)) {
        order[j + 1] = order[j];
        j--;
      }
      order[j + 1] = id;
    }
    for (let place = 0; place < order.length; place++) if (order[place] > 0) rivals[order[place] - 1].place = place + 1;
  };

  const script: IRaceScript = {
    car,
    field,
    get metres() {
      return metres;
    },
    get cut() {
      return cut;
    },
    frame(progress, lane, dt) {
      const t = timeline.time(progress);
      const from = metres;
      metres = timeline.metres(t);
      cut = Math.abs(metres - from) > CUT_M;
      if (metres < START_M) script.reset();

      const laneD = steerAt(playerSteer, -lane * LANE_M, playerMotion.v, STEER_OMEGA, dt);
      const playerD = playerGridD + (laneD - playerGridD) * smoothstep(metres, 0, GRID_BLEND_M);
      place(car, playerMotion, metres, playerD, dt);
      car.trauma = Math.max(0, car.trauma - TRAUMA_DECAY * dt);
      car.impact = 0;
      field.playerProgress = metres - lineM;

      const launch = smootherstep(t, 0, BLEND_T);
      let ahead = 0;
      for (let k = 0; k < rivals.length; k++) {
        const own = offsets[k] + timeline.metres(t);
        const before = rivalMetres[k] - from;
        const m = own + (timeline.metres(t + gapAt(keys[k], t)) - own) * launch;
        rivalMetres[k] = m;
        const gap = m - metres;

        // the racing line, or room for the visitor's car when close; out of the grid box gently either way
        track.sample(timeline.s(m), sample);
        let target = sample.line;
        if (Math.abs(gap) < NEAR_M) {
          if (side[k] === 0) side[k] = playerD > 0 ? -1 : 1;
          else if (Math.abs(gap) > CLEAR_M && side[k] * playerD > 1) side[k] = -side[k];
          target = side[k] * Math.min(YIELD_D, (side[k] > 0 ? sample.edgeLeft : sample.edgeRight) - EDGE_MARGIN);
        } else side[k] = 0;
        const gridD = track.gridD[rivalSlots[k]];
        target = gridD + (target - gridD) * smoothstep(m - offsets[k], 0, RIVAL_BLEND_M);

        const rival = rivals[k];
        let d = steerAt(rivalSteer[k], target, rivalMotion[k].v, LINE_OMEGA, dt);
        // alongside the visitor's car, never through it: the rival holds a car's width and a gap away
        if (Math.abs(gap) < ALONGSIDE_M && Math.abs(d - playerD) < SIDE_GAP_M) {
          const away = side[k] !== 0 ? side[k] : d >= playerD ? 1 : -1;
          d = rivalSteer[k].d = playerD + away * SIDE_GAP_M;
          // off the grid only: the cars leave their boxes side by side
          if (!brushed[k] && dt > 0 && !cut && metres > GRID_BLEND_M && away * playerD > NEAR_MISS.off) {
            brushed[k] = 1;
            car.trauma = NEAR_MISS.trauma;
            car.impact = NEAR_MISS.sparks;
            car.impactSide = away;
            onNearMiss();
          }
        }
        place(rival, rivalMotion[k], m, d, dt);
        rival.progress = m - lineM;
        rival.finished = m >= timeline.finishM;
        if (gap <= -PASSED_M) {
          rival.passed = true;
          if (!celebrated[k] && before > -PASSED_M && !cut) {
            celebrated[k] = 1;
            ahead = -1 - k;
          }
        }
      }
      sortField();

      if (crossed(from, START_M) && !marks.start) {
        marks.start = true;
        moment('start');
      }
      // a pass that leaves nobody ahead is the lead
      if (ahead < 0) moment(field.order[0] === 0 ? 'lead' : 'overtake', -ahead);
      if (sphereM >= 0 && crossed(from, sphereM) && !marks.sphere) {
        marks.sphere = true;
        moment('sphere');
      }
      if (crossed(from, timeline.finishM) && !marks.finish) {
        marks.finish = true;
        moment('finish');
      }
    },
    reset() {
      celebrated.fill(0);
      brushed.fill(0);
      marks.start = false;
      marks.sphere = false;
      marks.finish = false;
      for (const rival of rivals) rival.passed = false;
    },
  };
  return script;
};
