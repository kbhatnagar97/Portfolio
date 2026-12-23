// From what the visitor does to what the player's car is asked (gdd 4 and 5.3, v3 section 4): the steering target of
// Assisted and Pro, line assist, auto hold, Push, the assist speed and boost. Under Autodrive the rival driver drives
// the car, and any steer input takes over for 3 s before the target blends back. Runs every step, so numbers cross
// calls inside objects, as in sim/vehicle.ts.
import type { IInputFrame, ITrack, TAssistMode } from '../contracts';
import { CAR_LENGTH, CAR_WIDTH } from './contact';
import { handShare } from './handling';
import { brakeCapability, G, gripLimit } from './limits';
import type { IAssistQuery, ILine, ILinePoint } from './line';
import { createRoomKeeper, type IRivalDriver, type IRoom, type ITraffic } from './rival';
import { OPEN_K, REACH_MARGIN, type IPedals, type IVehicle } from './vehicle';

/** v3 section 4 assist speed factors, the second with Push; Pro has none. */
export const ASSIST_FACTORS: Readonly<Record<TAssistMode, readonly [number, number] | null>> = {
  assisted: [0.96, 0.98],
  pro: null,
  real: null,
};
const REAL_TOUCH = 1.7; // a finger's travel to full lock, against the target steering's whole road
const REAL_STEADY = 0.6; // Space takes this much off the hands while it brakes
// Real: a hand on the wheel's rim. It plays what the visitor's hands ask for this far ahead, and only when that ends in a
// barrier turns the wheel to the nearest thing that does not; when nothing does, it also comes off the power. It helps
// hands that steer and never drives for them: with the wheel left alone it lets go after a moment
const GUARD = { look: 0.8, step: 0.1, keep: 1.4, touch: 1.05, from: 8, tries: 8, ease: 16, lift: 0.8, brake: 0.3, handsS: 2, letGoS: 1, hand: 0.04 };
const TURN_IN = 1 - Math.exp(-GUARD.step / 0.13); // how much of a new steering angle the car has taken up after one look step
const KEY_RATE_SLOW = 7; // m/s the target moves under a held key, easing to the fast rate at 300 km/h
const KEY_RATE_FAST = 5.6;
const STEER_BUILD_S = 0.18; // keys build the target's sideways speed over this long and let it ease out as long
const STEADY_STEER = 0.5; // Space halves how far any steering moves the target
const STEADY_LINE_RATE = 3; // m/s back toward the line while Space is held
// Assisted: in a bend the target stays this close to the line, and the room closes and opens by this much a metre before
// and after it, so no steering ever puts the car in a wall there
const BEND = { curvature: OPEN_K, room: 0.9, widen: 0.055, ride: 2, draw: 0.2, drawShare: 0.085 }; // with this little room the target moves with the line, steering or not
// and through a chicane, where the line itself sweeps across the road, less still: metres across a metre along, and the share left
const SWEEP = { from: 0.15, full: 0.25, left: 0.3, over: 4 };
// Assisted keeps this much more from a barrier, sees one stepping in ahead (metres across a metre along), and lets a quick
// hand move the target no faster than the car can follow, slower the nearer the barrier: it always stops in time
const EDGE = { room: 0.5, widen: 0.06, slew: 8, stop: 18, creep: 0.6 };
const LATE = { free: 0.4, cost: 0.07, most: 0.2 }; // still outside that room, the car brakes for a tighter bend: a share of the corner speed a metre
// Assisted: a thumb and the mouse say how far off the line, so at rest they keep to it
const MOVE_M = 0.8; // hands that move the target less than this are at rest
const MOVE_FOR_S = 3; // a move counts this long: the rival it goes for gives room
const HAND_EASE = 8; // per second
const RIDE_MS = 2; // hands moving the target at this many m/s have taken it off the line's own way across the road
const QUIET_S = 0.6; // and this long after it the assist watches the cars alongside again
const LINE_ASSIST_WAIT_S = 0.8;
const LINE_ASSIST_RATE = 1.5; // m/s back toward the line
const MOUSE_EASE = 3; // per second: back on the line within about 1 s once the pointer leaves
export const TAKEOVER_S = 3;
export const BLEND_S = 0.6;
const AUTO_HOLD_AFTER_S = 2.5;
const AUTO_HOLD_DECEL = 0.5 * G;
const ASSIST_BRAKE_SPAN = 3; // m/s over the assist speed that asks for full brakes
const SWERVE_M = 2; // a target this far across from the car is a swerve: the aero closes
const KISS_MS = 0.8; // Assisted closes on a car straight ahead at no more than this
const TUCK_M = 2.2; // and stops closing this far behind it, so it never shoves its way through
const TUCK_GAIN = 0.8; // m/s slower than the car ahead per metre inside that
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
  kick: number; // times the battery's power while a ring's boost runs
  readonly pedals: IPedals;
  readonly status: IDriverStatus;
  /** Target on the car where it stands; on the grid, after a seek and on a mode change. */
  reset(): void;
  /** One step of the visitor's input while racing. */
  drive(frame: Readonly<IInputFrame>, dt: number): IPedals;
}

export const createDriver = (track: ITrack, line: ILine, vehicle: IVehicle, auto: IRivalDriver, traffic: ITraffic, self: number): IDriver => {
  const { car, motion } = vehicle;
  const { wallLeft, wallRight, curvature, count } = track.tables;
  const { length } = track;
  const half = length / 2;
  const pedals: IPedals = { throttle: 0, brake: 0, drive: 1, target: 0, targetRate: 0, targetAccel: 0, boost: false, offLine: false };
  const status: IDriverStatus = { pushing: false, holding: false, stoppedS: 0 };
  const lp: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const ask: IAssistQuery = { s: 0, speed: 0, factor: 1, assist: 0 };
  const room: IRoom = { target: 0, lineD: 0, held: false };
  const keepRoom = createRoomKeeper(track, traffic, self);
  const reach = { left: 0, right: 0 }; // how far each side of the centre the target may go where the car is, m
  // Assisted: by metre, how far from the line the target may go
  const bendRoom = Float32Array.from(track.tables.curvature, (k, i) => {
    const sweep = Math.abs(track.tables.line[(i + SWEEP.over) % count] - track.tables.line[(i - SWEEP.over + count) % count]) / (2 * SWEEP.over);
    if (Math.abs(k) < BEND.curvature && sweep < SWEEP.from) return Infinity;
    return BEND.room * (1 - (1 - SWEEP.left) * Math.min(1, Math.max(0, (sweep - SWEEP.from) / (SWEEP.full - SWEEP.from))));
  });
  for (let i = 1; i <= 2 * count; i++) bendRoom[i % count] = Math.min(bendRoom[i % count], bendRoom[(i - 1) % count] + BEND.widen);
  for (let i = 2 * count; i >= 0; i--) bendRoom[i % count] = Math.min(bendRoom[i % count], bendRoom[(i + 1) % count] + BEND.widen);
  const steer = {
    target: 0,
    offset: 0, // target minus the line while locked
    locked: true, // the target rides the line
    live: false, // the visitor steered this step
    kind: 'none' as TSteerKind,
    sinceSteer: 0,
    anchor: 0, // where the finger landed: across the road, or from the line in Assisted
    touching: false,
    hand: 0, // the finger or the mouse at the last move
    handWas: 0, // and at the last step
    handMs: 0, // how fast it moves the target, smoothed
    moveS: Infinity, // seconds since the hands last moved the target
    takeover: 0,
    blend: 1, // 1 when Autodrive's blend back is done
    blendFrom: 0, // target minus Autodrive's target when the takeover ended
    zeroCharge: 0,
    rate: 0, // m/s the keys move the target at, to the right
    room: Infinity, // Assisted: how far from the line the target may go here
    guard: 0, // Real: what the barriers ahead add to the wheel, eased
    beyond: 0, // and 1 when no steering would clear them
    late: 0, // the same, eased
    aloneS: 0, // Real: seconds since the visitor last held the wheel over
  };
  const ahead = { gap: 0, speed: 0, braking: 0 };

  // and where the barriers let it go, a wall that steps in ahead already counted
  const edges = [wallLeft, wallRight].map((wall) => {
    const safe = Float32Array.from(wall);
    for (let i = 2 * count; i >= 0; i--) safe[i % count] = Math.min(safe[i % count], safe[(i + 1) % count] + EDGE.widen);
    return safe;
  });

  /** Reads the line and the reach under the car; the target follows the line when locked. */
  const follow = () => {
    lp.s = car.s;
    line.sample(lp);
    const cell = Math.min(count - 1, Math.floor(car.s));
    const guided = driver.mode === 'assisted' && !driver.autodrive;
    // never less than the line itself needs
    reach.left = guided ? Math.max(edges[0][cell] - REACH_MARGIN - EDGE.room, lp.d) : wallLeft[cell] - REACH_MARGIN;
    reach.right = guided ? Math.max(edges[1][cell] - REACH_MARGIN - EDGE.room, -lp.d) : wallRight[cell] - REACH_MARGIN;
    steer.room = guided ? bendRoom[cell] : Infinity;
    if (steer.locked || steer.room < BEND.ride) steer.target = lp.d + steer.offset;
    else steer.offset = steer.target - lp.d;
  };

  /** How far the target may move this step toward a barrier `space` metres from where it is; the line itself always may. */
  const stride = (space: number, line: number, dt: number) => Math.max(line, Math.min(EDGE.slew, EDGE.creep + Math.sqrt(2 * EDGE.stop * Math.max(0, space))) * dt);

  /** Writes the target into the pedals, clamped to the reach; the assist never squeezes a car alongside. */
  const aim = (dt: number) => {
    const off = steer.target - lp.d;
    if (Math.abs(off) > steer.room) {
      // drawn in no faster than a car drifts across a road at this speed: off the grid the line may be the road's width away
      const was = Math.abs(pedals.target - lp.d) - (BEND.draw + BEND.drawShare * car.speed) * dt;
      steer.offset = Math.sign(off) * Math.min(Math.abs(off), Math.max(steer.room, was));
      steer.target = lp.d + steer.offset;
    }
    let clamped = steer.target > reach.left || steer.target < -reach.right;
    if (clamped) steer.target = steer.target > reach.left ? reach.left : -reach.right;
    if (driver.mode === 'assisted') {
      const from = pedals.target;
      const line = lp.slope * motion.sRate * dt;
      steer.target = Math.min(from + stride(reach.left - from, line, dt), Math.max(from - stride(reach.right + from, -line, dt), steer.target));
      steer.offset = steer.target - lp.d;
    }
    if (!steer.live || steer.moveS > QUIET_S) {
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
    let ride = 0;
    if (!clamped) {
      if (steer.locked || steer.room < BEND.ride) ride = 1;
      else if (driver.mode === 'assisted' && steer.kind !== 'keys') ride = Math.max(0, 1 - steer.handMs / RIDE_MS);
    }
    pedals.targetRate = ride * lp.slope * motion.sRate;
    pedals.targetAccel = ride * (lp.bend * motion.sRate * motion.sRate + lp.slope * motion.sAccel);
  };

  /**
   * Assisted and Pro: the mouse band spans the reach, keys move the target, a finger moves it from where it landed. In
   * Assisted the middle of the band is the line, and the finger's place rides along with it.
   */
  const steerByInput = (frame: Readonly<IInputFrame>, dt: number) => {
    const span = (reach.left + reach.right) / 2;
    const before = steer.target;
    const lineD = driver.mode === 'assisted' ? lp.d : 0;
    if (frame.touchLive) {
      if (!steer.touching) steer.anchor = steer.target - lineD;
      if (driver.mode === 'assisted') {
        // where it landed soon means the line, however far off it the car was
        const back = LINE_ASSIST_RATE * dt;
        steer.anchor -= Math.min(back, Math.max(-back, steer.anchor));
      }
      steer.target = lineD + steer.anchor - frame.touchU * span;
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
      steer.target = lineD - u * (u <= 0 ? reach.left - lineD : reach.right + lineD);
      steer.kind = 'mouse';
    }
    steer.touching = frame.touchLive;
    const hand = frame.touchLive ? frame.touchU : frame.pointerLive ? frame.steerU : steer.hand;
    steer.handMs += ((Math.abs(hand - steer.handWas) * span) / dt - steer.handMs) * Math.min(1, HAND_EASE * dt);
    steer.handWas = hand;
    if (frame.steerAxis !== 0 || frame.nudgeU !== 0 || Math.abs(hand - steer.hand) * span > MOVE_M) {
      steer.hand = hand;
      steer.moveS = 0;
    } else steer.moveS += dt;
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
      return;
    }
    if (steer.kind === 'touch') steer.locked = true;
    if (steer.sinceSteer > LINE_ASSIST_WAIT_S) {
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
      aim(dt);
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
    const space = ahead.gap - CAR_LENGTH - TUCK_M;
    const kiss = ahead.speed + (space > 0 ? Math.sqrt(KISS_MS * KISS_MS + 2 * decel * space) : TUCK_GAIN * space);
    if (car.speed <= kiss) return;
    pedals.throttle = 0;
    pedals.brake = Math.max(pedals.brake, Math.min(1, (car.speed - kiss) / KISS_SPAN));
  };

  /** Real: how long the car stays off the barriers turning at `turn` m/s², left positive; Infinity past the look ahead. */
  const lasts = (turn: number, grip: number) => {
    let { d, vd, s, speed: v, accelLat: a } = car;
    const slowing = Math.min(45, Math.max(0, -car.accelLong)) * GUARD.step;
    for (let t = GUARD.step; t <= GUARD.look; t += GUARD.step) {
      a += (turn - a) * TURN_IN;
      // the road's own bend, no more than the tyres hold: before a corner the car will still slow for it
      const bend = curvature[Math.min(count - 1, Math.floor(track.wrap(s)))] * v * v;
      vd += (a - Math.min(grip, Math.max(-grip, bend))) * GUARD.step;
      d += vd * GUARD.step;
      s += v * GUARD.step;
      v = Math.max(GUARD.from, v - slowing);
      const cell = Math.min(count - 1, Math.floor(track.wrap(s)));
      // already this close to one, it may stay there
      if (d > Math.max(wallLeft[cell] - GUARD.keep, Math.min(wallLeft[cell] - GUARD.touch, car.d + 0.05))) return t;
      if (d < Math.min(GUARD.keep - wallRight[cell], Math.max(GUARD.touch - wallRight[cell], car.d - 0.05))) return t;
    }
    return Infinity;
  };

  /** Real: the wheel the barriers leave the visitor, from the one the hands ask for. */
  const guard = (u: number) => {
    steer.beyond = 0;
    if (car.speed < GUARD.from) return u;
    const grip = gripLimit(car.speed, 1);
    const full = handShare(car.speed) * grip;
    const wish = -u * full;
    let longest = lasts(wish, grip);
    if (longest === Infinity) return u;
    let turn = wish;
    for (let k = 1; k <= 2 * GUARD.tries && longest < Infinity; k++)
      for (const side of [1, -1]) {
        const other = wish + (side * k * full) / GUARD.tries;
        if (Math.abs(other) > full + 1e-6) continue;
        const time = lasts(other, grip);
        if (time <= longest) continue;
        longest = time;
        turn = other;
      }
    if (longest < Infinity) steer.beyond = 1;
    return -turn / full;
  };

  /** Real: the hands turn the front wheels; the mouse band and a finger's travel both end at full lock. */
  const steerFreely = (frame: Readonly<IInputFrame>, dt: number) => {
    let u = 0;
    if (frame.touchLive) u = frame.touchU * REAL_TOUCH;
    else if (frame.steerAxis !== 0) u = frame.steerAxis;
    else if (frame.pointerLive) u = Math.sign(frame.steerU) * Math.abs(frame.steerU) ** 1.35; // fine near the middle
    if (frame.steady) u *= REAL_STEADY;
    // eased in and out, so the help is felt and not seen
    steer.aloneS = Math.abs(u) > GUARD.hand ? 0 : steer.aloneS + dt;
    const held = Math.min(1, Math.max(0, 1 - (steer.aloneS - GUARD.handsS) / GUARD.letGoS));
    const help = held > 0 ? guard(u) - u : 0;
    steer.guard += (help * held - steer.guard) * Math.min(1, GUARD.ease * dt);
    steer.late += (steer.beyond * held - steer.late) * Math.min(1, GUARD.ease * dt);
    u += steer.guard;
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
    kick: 1,
    pedals,
    status,
    reset() {
      lp.s = car.s;
      line.sample(lp);
      steer.target = car.d;
      pedals.target = car.d;
      steer.offset = car.d - lp.d;
      steer.locked = driver.mode === 'assisted';
      steer.live = false;
      steer.kind = 'none';
      steer.sinceSteer = 0;
      steer.touching = false;
      steer.moveS = Infinity;
      steer.handMs = 0;
      steer.guard = 0;
      steer.late = 0;
      steer.aloneS = 0;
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
      pedals.kick = driver.kick;
      pedals.free = false;
      if (driver.autodrive) {
        autodrive(frame, dt);
        status.pushing = false;
        status.holding = false;
        status.stoppedS = 0;
      } else {
        if (driver.mode === 'real') steerFreely(frame, dt);
        else {
          steerByInput(frame, dt);
          aim(dt);
        }
        pedals.brake = frame.steady ? 1 : frame.brake;
        const late = driver.mode === 'real' ? steer.late : 0;
        pedals.brake = Math.max(pedals.brake, late > 0.5 ? GUARD.brake * late : 0);
        pedals.throttle = frame.charge * (pedals.brake > 0.05 ? 0 : 1) * (1 - GUARD.lift * late);
        steer.zeroCharge = (steer.zeroCharge + dt) * (frame.charge > 0 ? 0 : 1);
        status.holding = factors !== null && steer.zeroCharge >= AUTO_HOLD_AFTER_S;
        if (status.holding) pedals.brake = Math.max(pedals.brake, AUTO_HOLD_DECEL / brakeCapability(car.speed));
        status.stoppedS = (status.stoppedS + dt) * (status.holding && car.speed < 0.1 ? 1 : 0);
        status.pushing = factors !== null && frame.push;
        if (factors) {
          const late = Math.abs(car.d - lp.d) - steer.room - LATE.free;
          ask.factor = (frame.push ? factors[1] : factors[0]) - Math.min(LATE.most, LATE.cost * Math.max(0, late));
          assist();
        }
      }
      pedals.offLine = Math.abs(pedals.target - car.d) > SWERVE_M;
      pedals.steered = driver.autodrive || (driver.mode === 'real' ? steer.aloneS : steer.moveS) < MOVE_FOR_S;
      return pedals;
    },
  };
  return driver;
};
