// From what the visitor does to what the player's car is asked (gdd 4 and 5.3, v3 section 4): the steering target of
// Assisted and Pro, line assist, auto hold, Push, the assist speed and boost. Under Autodrive the rival driver drives
// the car, and any steer input takes over for 3 s before the target blends back. Runs every step, so numbers cross
// calls inside objects, as in sim/vehicle.ts.
import type { IInputFrame, ITrack, TAssistMode } from '../contracts';
import { CAR_LENGTH, CAR_WIDTH } from './contact';
import { brakeCapability, G } from './limits';
import type { IAssistQuery, ILine, ILinePoint } from './line';
import { createRoomKeeper, type IRivalDriver, type IRoom, type ITraffic } from './rival';
import { REACH_MARGIN, type IPedals, type IVehicle } from './vehicle';

/** v3 section 4 assist speed factors, the second with Push; Pro has none. */
export const ASSIST_FACTORS: Readonly<Record<TAssistMode, readonly [number, number] | null>> = {
  assisted: [0.96, 0.98],
  pro: null,
  real: null,
};
const REAL_TOUCH = 1.7; // a finger's travel to full lock, against the target steering's whole road
const REAL_STEADY = 0.6; // Space takes this much off the hands while it brakes
const KEY_RATE_SLOW = 5; // m/s the target moves under a held key, easing to the fast rate at 300 km/h
const KEY_RATE_FAST = 3;
const STEER_BUILD_S = 0.25; // keys build the target's sideways speed over this long and let it ease out as long
const STEADY_STEER = 0.5; // Space halves how far any steering moves the target
const STEADY_LINE_RATE = 3; // m/s back toward the line while Space is held
const LINE_ASSIST_WAIT_S = 0.8;
const LINE_ASSIST_RATE = 1.5; // m/s back toward the line
const MOUSE_EASE = 3; // per second: back on the line within about 1 s once the pointer leaves
export const TAKEOVER_S = 3;
export const BLEND_S = 0.6;
const AUTO_HOLD_AFTER_S = 2.5;
const AUTO_HOLD_DECEL = 0.5 * G;
const ASSIST_BRAKE_SPAN = 3; // m/s over the assist speed that asks for full brakes
const SWERVE_M = 2; // a target this far across from the car is a swerve: the aero closes
const KISS_MS = 0.8; // Assisted closes on a car straight ahead at no more than this at contact: a rub, never a hit
const KISS_DECEL = 10; // m/s² that closing is planned with
const KISS_DECEL_BRAKING = 3;
const NO_BRAKE = 0.01;
const KISS_SPAN = 1; // m/s over the kiss speed that asks for full brakes
const KISS_LANE = CAR_WIDTH + 0.3; // across, a car this close to the car or its target is on a collision course
const TOP = 300 / 3.6;

type TSteerKind = 'none' | 'mouse' | 'keys' | 'touch';

export interface IDriverStatus {
  pushing: boolean; // Push raised the assist speed this step
  holding: boolean; // auto hold is braking
  stoppedS: number; // seconds stopped under auto hold
}

export interface IDriver {
  mode: TAssistMode;
  autodrive: boolean;
  launch: number; // share of the engine's push, below 1 only during a slow launch (gdd 8.2)
  readonly pedals: IPedals;
  readonly status: IDriverStatus;
  /** Target on the car where it stands; on the grid, after a seek and on a mode change. */
  reset(): void;
  /** One step of the visitor's input while racing. */
  drive(frame: Readonly<IInputFrame>, dt: number): IPedals;
}

export const createDriver = (track: ITrack, line: ILine, vehicle: IVehicle, auto: IRivalDriver, traffic: ITraffic, self: number): IDriver => {
  const { car, motion } = vehicle;
  const { wallLeft, wallRight, count } = track.tables;
  const { length } = track;
  const half = length / 2;
  const pedals: IPedals = { throttle: 0, brake: 0, drive: 1, target: 0, targetRate: 0, targetAccel: 0, boost: false, offLine: false };
  const status: IDriverStatus = { pushing: false, holding: false, stoppedS: 0 };
  const lp: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const ask: IAssistQuery = { s: 0, speed: 0, factor: 1, assist: 0 };
  const room: IRoom = { target: 0, lineD: 0, held: false };
  const keepRoom = createRoomKeeper(track, traffic, self);
  const reach = { left: 0, right: 0 }; // how far each side of the centre the target may go where the car is, m
  const steer = {
    target: 0,
    offset: 0, // target minus the line while locked
    locked: true, // the target rides the line
    live: false, // the visitor steered this step
    kind: 'none' as TSteerKind,
    sinceSteer: 0,
    anchor: 0,
    touching: false,
    takeover: 0,
    blend: 1, // 1 when Autodrive's blend back is done
    blendFrom: 0, // target minus Autodrive's target when the takeover ended
    zeroCharge: 0,
    rate: 0, // m/s the keys move the target at, to the right
  };
  const ahead = { gap: 0, speed: 0, braking: 0 };

  /** Reads the line and the reach under the car; the target follows the line when locked. */
  const follow = () => {
    lp.s = car.s;
    line.sample(lp);
    const cell = Math.min(count - 1, Math.floor(car.s));
    reach.left = wallLeft[cell] - REACH_MARGIN;
    reach.right = wallRight[cell] - REACH_MARGIN;
    if (steer.locked) steer.target = lp.d + steer.offset;
    else steer.offset = steer.target - lp.d;
  };

  /** Writes the target into the pedals, clamped to the reach; the assist never squeezes a car alongside. */
  const aim = () => {
    let clamped = steer.target > reach.left || steer.target < -reach.right;
    if (clamped) steer.target = steer.target > reach.left ? reach.left : -reach.right;
    if (!steer.live) {
      room.target = steer.target;
      room.lineD = lp.d;
      keepRoom(room);
      if (room.held) {
        steer.target = room.target;
        steer.offset = steer.target - lp.d;
        clamped = true;
      }
    }
    pedals.target = steer.target;
    const ride = steer.locked && !clamped ? 1 : 0;
    pedals.targetRate = ride * lp.slope * motion.sRate;
    pedals.targetAccel = ride * (lp.bend * motion.sRate * motion.sRate + lp.slope * motion.sAccel);
  };

  /** Assisted and Pro: the mouse band spans the reach, keys move the target, a finger moves it from where it landed. */
  const steerByInput = (frame: Readonly<IInputFrame>, dt: number) => {
    const span = (reach.left + reach.right) / 2;
    const before = steer.target;
    if (frame.touchLive) {
      if (!steer.touching) steer.anchor = steer.target;
      steer.target = steer.anchor - frame.touchU * span;
      steer.kind = 'touch';
      steer.rate = 0;
    } else if (frame.steerAxis !== 0 || steer.rate !== 0) {
      // inertia: the sideways speed builds and eases out, so a change of direction never snaps
      const top = KEY_RATE_SLOW - (KEY_RATE_SLOW - KEY_RATE_FAST) * Math.min(1, car.speed / TOP);
      const most = (top / STEER_BUILD_S) * dt;
      steer.rate += Math.min(most, Math.max(-most, frame.steerAxis * top - steer.rate));
      steer.target -= steer.rate * dt;
      steer.kind = 'keys';
    } else if (frame.pointerLive) {
      const u = frame.steerU;
      steer.target = u <= 0 ? -u * reach.left : -u * reach.right;
      steer.kind = 'mouse';
    }
    steer.touching = frame.touchLive;
    if (frame.nudgeU !== 0) {
      steer.target -= frame.nudgeU;
      steer.kind = 'touch';
    }
    if (frame.steady) {
      steer.target = before + (steer.target - before) * STEADY_STEER;
      const pull = STEADY_LINE_RATE * dt;
      steer.target -= Math.min(pull, Math.max(-pull, steer.target - lp.d));
      steer.offset = steer.target - lp.d;
    }
    steer.live = frame.touchLive || frame.steerAxis !== 0 || steer.rate !== 0 || (frame.pointerLive && steer.kind === 'mouse') || frame.nudgeU !== 0;
    if (steer.live) {
      steer.sinceSteer = 0;
      steer.locked = false;
    } else {
      steer.sinceSteer += dt;
      if (driver.mode === 'assisted') release(dt);
    }
    if (steer.locked) steer.target = lp.d + steer.offset;
    else steer.offset = steer.target - lp.d;
  };

  /** Line assist (gdd 4.5, 4.6, 5.3): released, the target drifts back onto the line after 0.8 s. */
  const release = (dt: number) => {
    if (steer.kind === 'mouse') {
      steer.locked = true;
      steer.offset *= Math.exp(-MOUSE_EASE * dt);
    } else if (steer.sinceSteer > LINE_ASSIST_WAIT_S) {
      steer.locked = true;
      const step = LINE_ASSIST_RATE * dt;
      steer.offset -= Math.min(step, Math.max(-step, steer.offset));
    }
  };

  /** Autodrive: the rival driver's pedals; a steer input takes over for 3 s, then the target blends back over 0.6 s. */
  const autodrive = (frame: Readonly<IInputFrame>, dt: number) => {
    const driven = auto.drive(dt);
    pedals.throttle = driven.throttle;
    pedals.brake = driven.brake;
    pedals.boost = pedals.boost || auto.boost;
    if (frame.steerTouched) steer.takeover = TAKEOVER_S;
    if (steer.takeover > 0) {
      steer.takeover -= dt;
      steerByInput(frame, dt);
      aim();
      if (steer.takeover <= 0) {
        steer.blend = 0;
        steer.blendFrom = steer.target - driven.target;
      }
      return;
    }
    steer.live = false;
    steer.blend = Math.min(1, steer.blend + dt / BLEND_S);
    steer.target = driven.target + steer.blendFrom * (1 - steer.blend);
    steer.offset = steer.target - lp.d;
    steer.locked = true;
    pedals.target = steer.target;
    pedals.targetRate = driven.targetRate;
    pedals.targetAccel = driven.targetAccel;
  };

  /** The nearest car ahead on a collision course with this one, lanes measured from the line; false when none. */
  const findAhead = () => {
    const own = car.d - lp.d;
    const aim = pedals.target - lp.d;
    ahead.gap = Infinity;
    for (let id = 0; id < traffic.cars.length; id++) {
      if (id === self || traffic.active[id] === 0) continue;
      let g = traffic.cars[id].s - car.s;
      if (g > half) g -= length;
      else if (g < -half) g += length;
      // in the lane, or moving into it
      const lane = traffic.offset[id];
      const going = traffic.aim[id];
      if (g <= 0 || g >= ahead.gap) continue;
      if (Math.min(Math.abs(lane - own), Math.abs(lane - aim), Math.abs(going - own), Math.abs(going - aim)) >= KISS_LANE) continue;
      ahead.gap = g;
      ahead.speed = traffic.cars[id].speed;
      ahead.braking = traffic.cars[id].brake > NO_BRAKE ? 1 : 0;
    }
    return ahead.gap < Infinity;
  };

  /** gdd 5.2 step 2: the assist speed at ask.factor caps the throttle and adds brakes; a car ahead is closed on softly. */
  const assist = () => {
    ask.s = car.s;
    ask.speed = car.speed;
    line.assistSpeed(ask);
    if (car.speed > ask.assist) {
      pedals.throttle = 0;
      pedals.brake = Math.max(pedals.brake, Math.min(1, (car.speed - ask.assist) / ASSIST_BRAKE_SPAN));
    }
    if (!findAhead()) return;
    // planned gently behind a braking car, which may yet brake harder
    const decel = KISS_DECEL - ahead.braking * (KISS_DECEL - KISS_DECEL_BRAKING);
    const kiss = ahead.speed + Math.sqrt(KISS_MS * KISS_MS + 2 * decel * Math.max(0, ahead.gap - CAR_LENGTH));
    if (car.speed <= kiss) return;
    pedals.throttle = 0;
    pedals.brake = Math.max(pedals.brake, Math.min(1, (car.speed - kiss) / KISS_SPAN));
  };

  /** Real: the hands turn the front wheels; the mouse band and a finger's travel both end at full lock. */
  const steerFreely = (frame: Readonly<IInputFrame>) => {
    let u = 0;
    if (frame.touchLive) u = frame.touchU * REAL_TOUCH;
    else if (frame.steerAxis !== 0) u = frame.steerAxis;
    else if (frame.pointerLive) u = Math.sign(frame.steerU) * Math.abs(frame.steerU) ** 1.35; // fine near the middle
    if (frame.steady) u *= REAL_STEADY;
    pedals.free = true;
    pedals.wheel = Math.min(1, Math.max(-1, u));
    // what the traffic reads as the player's intent, and where the rails would pick up again
    steer.target = car.d + car.vd * 0.4;
    steer.offset = steer.target - lp.d;
    pedals.target = steer.target;
    pedals.targetRate = 0;
    pedals.targetAccel = 0;
  };

  const driver: IDriver = {
    mode: 'assisted',
    autodrive: false,
    launch: 1,
    pedals,
    status,
    reset() {
      lp.s = car.s;
      line.sample(lp);
      steer.target = car.d;
      steer.offset = car.d - lp.d;
      steer.locked = driver.mode === 'assisted';
      steer.live = false;
      steer.kind = 'none';
      steer.sinceSteer = 0;
      steer.touching = false;
      steer.takeover = 0;
      steer.blend = 1;
      steer.blendFrom = 0;
      steer.zeroCharge = 0;
      steer.rate = 0;
      status.pushing = false;
      status.holding = false;
      status.stoppedS = 0;
    },
    drive(frame, dt) {
      const factors = ASSIST_FACTORS[driver.mode];
      follow();
      pedals.drive = driver.launch;
      pedals.boost = frame.boost;
      pedals.free = false;
      if (driver.autodrive) {
        autodrive(frame, dt);
        status.pushing = false;
        status.holding = false;
        status.stoppedS = 0;
      } else {
        if (driver.mode === 'real') steerFreely(frame);
        else {
          steerByInput(frame, dt);
          aim();
        }
        pedals.brake = frame.steady ? 1 : frame.brake;
        pedals.throttle = frame.charge * (pedals.brake > 0.05 ? 0 : 1);
        steer.zeroCharge = (steer.zeroCharge + dt) * (frame.charge > 0 ? 0 : 1);
        status.holding = factors !== null && steer.zeroCharge >= AUTO_HOLD_AFTER_S;
        if (status.holding) pedals.brake = Math.max(pedals.brake, AUTO_HOLD_DECEL / brakeCapability(car.speed));
        status.stoppedS = (status.stoppedS + dt) * (status.holding && car.speed < 0.1 ? 1 : 0);
        status.pushing = factors !== null && frame.push;
        if (factors) {
          ask.factor = frame.push ? factors[1] : factors[0];
          assist();
        }
      }
      pedals.offLine = Math.abs(pedals.target - car.d) > SWERVE_M;
      return pedals;
    },
  };
  return driver;
};
