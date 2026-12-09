// From what the visitor does to what the car is asked (gdd 4 and 5.3): the steering target of each mode, line assist,
// Autodrive's takeover, auto hold, Push and the assist speed. Also the autopilot that drives the reference lap. Runs
// every step, so numbers cross calls inside objects, as in sim/vehicle.ts.
import type { IInputFrame, ITrack, TAssistMode } from '../contracts';
import { brakeCapability, G } from './limits';
import type { IAssistQuery, ILine, ILinePoint } from './line';
import { REACH_MARGIN, type IPedals, type IVehicle } from './vehicle';

/** gdd 5.3 assist speed factors, the second with Push; Pro has none. Tuned on the real simulation (gdd 5.10). */
export const ASSIST_FACTORS: Readonly<Record<TAssistMode, readonly [number, number] | null>> = {
  cruise: [0.72, 0.75],
  assisted: [0.94, 0.97],
  pro: null,
};
export const AUTODRIVE_FACTOR = 0.94;
const AUTODRIVE_THROTTLE = 0.85;
const CRUISE_SPAN_M = 3; // Cruise steers within this of the line
const KEY_RATE_SLOW = 5; // m/s the target moves under a held key, easing to the fast rate at 300 km/h
const KEY_RATE_FAST = 3;
const LINE_ASSIST_WAIT_S = 0.8;
const LINE_ASSIST_RATE = 1.5; // m/s back toward the line
const CRUISE_EASE = 7.5; // per second: the offset is 95 percent gone after 0.4 s once the pointer leaves
const ASSISTED_EASE = 3; // per second: back on the line within about 1 s
export const TAKEOVER_S = 3;
export const BLEND_S = 0.6;
const AUTO_HOLD_AFTER_S = 2.5;
const AUTO_HOLD_DECEL = 0.5 * G;
const ASSIST_BRAKE_SPAN = 3; // m/s over the assist speed that asks for full brakes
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
  readonly pedals: IPedals;
  readonly status: IDriverStatus;
  /** Target on the car where it stands; on the grid, after a seek and on a mode change. */
  reset(): void;
  /** One step of the visitor's input; drive below 1 is a slow launch. */
  drive(frame: Readonly<IInputFrame>, drive: number, dt: number): IPedals;
  /** The racing line at factor times its limit with a steady throttle, never faster than cap (m/s). */
  autopilot(factor: number, throttle: number, cap: number): IPedals;
}

export const createDriver = (track: ITrack, line: ILine, vehicle: IVehicle): IDriver => {
  const { car, motion } = vehicle;
  const { wallLeft, wallRight, count } = track.tables;
  const pedals: IPedals = { throttle: 0, brake: 0, drive: 1, target: 0, targetRate: 0, targetAccel: 0 };
  const status: IDriverStatus = { pushing: false, holding: false, stoppedS: 0 };
  const lp: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const ask: IAssistQuery = { s: 0, speed: 0, factor: 1, assist: 0 };
  const reach = { left: 0, right: 0 }; // how far each side of the centre the target may go where the car is, m
  const steer = {
    target: 0,
    offset: 0, // target minus the line while locked
    locked: true, // the target rides the line
    kind: 'none' as TSteerKind,
    sinceSteer: 0,
    anchor: 0,
    touching: false,
    takeover: 0,
    blend: 1, // 1 when Autodrive's blend back is done
    blendFrom: 0,
    zeroCharge: 0,
  };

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

  /** Writes the target into the pedals, clamped to the reach, with the line's motion fed forward when riding it. */
  const aim = () => {
    const reachLeft = reach.left;
    const reachRight = reach.right;
    const clamped = steer.target > reachLeft || steer.target < -reachRight;
    if (clamped) steer.target = steer.target > reachLeft ? reachLeft : -reachRight;
    pedals.target = steer.target;
    const ride = steer.locked && !clamped;
    pedals.targetRate = ride ? lp.slope * motion.sRate : 0;
    pedals.targetAccel = ride ? lp.bend * motion.sRate * motion.sRate + lp.slope * motion.sAccel : 0;
  };

  const steerByInput = (frame: Readonly<IInputFrame>, mode: TAssistMode, dt: number) => {
    const cruise = mode === 'cruise';
    const reachLeft = reach.left;
    const reachRight = reach.right;
    const span = cruise ? CRUISE_SPAN_M : (reachLeft + reachRight) / 2;
    if (frame.touchLive) {
      if (!steer.touching) steer.anchor = cruise ? steer.offset : steer.target;
      if (cruise) steer.offset = steer.anchor - frame.touchU * span;
      else steer.target = steer.anchor - frame.touchU * span;
      steer.kind = 'touch';
    } else if (frame.steerAxis !== 0) {
      const rate = KEY_RATE_SLOW - (KEY_RATE_SLOW - KEY_RATE_FAST) * Math.min(1, car.speed / TOP);
      if (cruise) steer.offset -= frame.steerAxis * rate * dt;
      else steer.target -= frame.steerAxis * rate * dt;
      steer.kind = 'keys';
    } else if (frame.pointerLive) {
      const u = frame.steerU;
      if (cruise) steer.offset = -u * span;
      else steer.target = u <= 0 ? -u * reachLeft : -u * reachRight;
      steer.kind = 'mouse';
    }
    steer.touching = frame.touchLive;
    if (frame.nudgeU !== 0) {
      if (cruise) steer.offset -= frame.nudgeU;
      else steer.target -= frame.nudgeU;
      steer.kind = 'touch';
    }
    const live = frame.touchLive || frame.steerAxis !== 0 || (frame.pointerLive && steer.kind === 'mouse') || frame.nudgeU !== 0;
    if (live) {
      steer.sinceSteer = 0;
      if (!cruise) steer.locked = false;
    } else {
      steer.sinceSteer += dt;
      if (mode !== 'pro') release(cruise, dt);
    }
    if (cruise) {
      steer.offset = Math.max(-span, Math.min(span, steer.offset));
      steer.locked = true;
    }
    if (steer.locked) steer.target = lp.d + steer.offset;
    else steer.offset = steer.target - lp.d;
  };

  /** Line assist (gdd 4.5, 4.6, 5.3): what the target does when nothing steers. */
  const release = (cruise: boolean, dt: number) => {
    if (steer.kind === 'mouse') {
      steer.locked = true;
      steer.offset *= Math.exp(-(cruise ? CRUISE_EASE : ASSISTED_EASE) * dt);
    } else if (steer.kind !== 'none' && steer.sinceSteer > LINE_ASSIST_WAIT_S) {
      steer.locked = true;
      const step = LINE_ASSIST_RATE * dt;
      steer.offset = steer.offset > step ? steer.offset - step : steer.offset < -step ? steer.offset + step : 0;
    }
  };

  /** Autodrive: any steer input takes over for 3 s, then the target blends back onto the line over 0.6 s. */
  const steerAutodrive = (frame: Readonly<IInputFrame>, dt: number) => {
    if (frame.steerTouched) steer.takeover = TAKEOVER_S;
    if (steer.takeover > 0) {
      steer.takeover -= dt;
      steerByInput(frame, driver.mode, dt);
      if (steer.takeover <= 0) {
        steer.blend = 0;
        steer.blendFrom = steer.target - lp.d;
      }
      return;
    }
    steer.locked = true;
    steer.blend = Math.min(1, steer.blend + dt / BLEND_S);
    steer.offset = steer.blendFrom * (1 - steer.blend);
    steer.target = lp.d + steer.offset;
  };

  /** gdd 5.2 step 2: the assist speed at ask.factor caps the throttle and adds brakes, never letting the car past cap. */
  const assist = (cap: number) => {
    ask.s = car.s;
    ask.speed = car.speed;
    line.assistSpeed(ask);
    const limit = Math.min(cap, ask.assist);
    if (car.speed > limit) {
      pedals.throttle = 0;
      pedals.brake = Math.max(pedals.brake, Math.min(1, (car.speed - limit) / ASSIST_BRAKE_SPAN));
    }
  };

  const driver: IDriver = {
    mode: 'cruise',
    autodrive: false,
    pedals,
    status,
    reset() {
      lp.s = car.s;
      line.sample(lp);
      steer.target = car.d;
      steer.offset = car.d - lp.d;
      steer.locked = driver.mode !== 'pro';
      steer.kind = 'none';
      steer.sinceSteer = 0;
      steer.touching = false;
      steer.takeover = 0;
      steer.blend = 0;
      steer.blendFrom = steer.offset;
      steer.zeroCharge = 0;
      status.pushing = false;
      status.holding = false;
      status.stoppedS = 0;
    },
    drive(frame, drive, dt) {
      const { mode, autodrive } = driver;
      follow();
      if (autodrive) steerAutodrive(frame, dt);
      else steerByInput(frame, mode, dt);
      aim();

      const factors = ASSIST_FACTORS[mode];
      pedals.drive = drive;
      pedals.brake = frame.brake;
      pedals.throttle = frame.brake > 0.05 ? 0 : autodrive ? AUTODRIVE_THROTTLE : frame.charge;
      steer.zeroCharge = frame.charge > 0 ? 0 : steer.zeroCharge + dt;
      status.holding = !autodrive && factors !== null && steer.zeroCharge >= AUTO_HOLD_AFTER_S;
      if (status.holding) pedals.brake = Math.max(pedals.brake, AUTO_HOLD_DECEL / brakeCapability(car.speed));
      status.stoppedS = status.holding && car.speed < 0.1 ? status.stoppedS + dt : 0;
      status.pushing = !autodrive && factors !== null && frame.push;
      if (autodrive) {
        ask.factor = AUTODRIVE_FACTOR;
        assist(Infinity);
      } else if (factors) {
        ask.factor = frame.push ? factors[1] : factors[0];
        assist(Infinity);
      }
      return pedals;
    },
    autopilot(factor, throttle, cap) {
      steer.locked = true;
      steer.offset = 0;
      follow();
      aim();
      pedals.drive = 1;
      pedals.brake = 0;
      pedals.throttle = throttle;
      ask.factor = factor;
      assist(cap);
      return pedals;
    },
  };
  return driver;
};
