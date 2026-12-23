// The free car of the Real driving mode: two axles on tyres that slip. The visitor turns the front wheels; everything
// after that is force. Each axle's grip comes from the same downforce curve the rest of the game uses (sim/limits.ts),
// split by the weight that braking and power throw forward and back, and shared between driving and cornering the way a
// real tyre shares it. The state is the car's own: speed ahead and to the side, yaw rate and the angle to the road, so it
// spins, slides and catches; sim/vehicle.ts turns that into metres along and across the lap. Numbers live on one object
// and nothing allocates, as everywhere in the step.
import { brakeCapability, G, gripLimit } from './limits';

export interface IFree {
  on: boolean;
  vx: number; // m/s ahead
  vy: number; // m/s to the car's left
  yaw: number; // rad/s, positive turning left
  angle: number; // the car's heading less the road's, positive to the left
  delta: number; // front wheel angle, positive left
  // what the last step asked of the tyres, 0..1 past their peak, for the smoke, the marks and the sound
  front: number;
  rear: number;
  spinUp: number; // the driven tyres lighting up
  lock: number; // the front tyres stopped by the brakes
}

export interface IFreeAsk {
  wheel: number; // -1 full left to 1 full right
  throttle: number;
  brake: number;
  drive: number; // m/s² the engine could give at this speed, boost included
  drag: number; // m/s² of drag, rolling and engine braking
  grip: number; // the corner's grip scale
  dirty: number; // share of grip lost to dirty air
  curvature: number;
}

export const createFree = (): IFree => ({ on: false, vx: 0, vy: 0, yaw: 0, angle: 0, delta: 0, front: 0, rear: 0, spinUp: 0, lock: 0 });

const TO_FRONT = 1.84; // metres from the centre of mass to each axle: 46 percent of the weight on the front
const TO_REAR = 1.56;
const BASE = TO_FRONT + TO_REAR;
const GYRATION2 = 1.75; // m², the radius of gyration squared: how hard the car is to turn
const CG_HEIGHT = 0.29;
const PEAK = 0.115; // rad of slip where a tyre grips best, about 6.5 degrees
const SHAPE = 1.38; // past the peak it lets go gently, to about 83 percent
const STIFF = Math.tan(Math.PI / 2 / SHAPE) / PEAK;
const REAR_EDGE = 1.12; // a little more rear than front: it pushes wide before it spins
const LOCK = (32 * Math.PI) / 180; // more than the drawn wheels turn: Monaco's hairpin is tighter than a real car's 22 degrees reaches on this road
const REACH = 1.2; // full lock asks the fronts for this much of their peak slip
const CALM_FROM = 38; // m/s from where the steering calms down, over this many more, by this share
const CALM_SPAN = 45;
const CALM_SHARE = 0.38;
const HAND_RATE = 11; // per second the wheel follows the hand
const CATCH = 0.86; // share of a slide the front wheels steer into on their own, as a real wheel does through its caster
const YAW_CALM = 1.6; // per second of yaw the car sheds by itself
const YAW_ROOM = 1.02; // it may turn this much faster than its grip could hold, a slide worth catching; past that it is held
const YAW_HOLD = 11; // per second
// stability: a slide is fun to a point, then keys and thumbs cannot catch it. From this angle between where the car points
// and where it goes, whatever turns it further round fades out by the second angle, and it is drawn back at this rate.
// Not at walking pace, where a tight turn alone makes an angle like that
const SLIDE = { from: 0.07, to: 0.2, back: 26, slow: 9, span: 9 };
const BRAKE_LEAD = 0.1; // the brakes follow the weight forward, and lead it by this much, so the fronts go first
const TC = 1.05; // how far past the rears' grip the power may go before it is cut
const TC_SLIDE = 0.6; // and the share a full slide of the rears takes off it
const SLOW = 6; // m/s: under this the car simply rolls where its wheels point

/** A tyre's side force as a share of its limit, for a slip angle. */
const curve = (slip: number) => Math.sin(SHAPE * Math.atan(STIFF * slip));
const over = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** The share of the grip full lock asks for at this speed. */
export const handShare = (v: number) => 1 - CALM_SHARE * over((v - CALM_FROM) / CALM_SPAN);

/** One step of the free car; ax and ay come back in out, m/s² in the car's frame. */
export const stepFree = (car: IFree, ask: Readonly<IFreeAsk>, dt: number, out: { ax: number; ay: number }) => {
  const v = Math.max(0.5, car.vx);
  const whole = gripLimit(v, ask.grip) * (1 - ask.dirty);

  // the weight each axle carries: at rest, plus what the last acceleration throws forward or back
  const shift = (CG_HEIGHT * out.ax) / (BASE * G * 1.6);
  const frontShare = Math.min(0.72, Math.max(0.26, TO_REAR / BASE - shift));
  const front = whole * frontShare;
  const rear = whole * (1 - frontShare) * REAR_EDGE;

  // the hand asks for slip at the front tyres, so full lock is always the most the car can turn, at any speed
  const toFront = Math.atan2(car.vy + TO_FRONT * car.yaw, v);
  const toRear = Math.atan2(car.vy - TO_REAR * car.yaw, v);
  const natural = Math.atan((BASE * whole) / (v * v));
  // linear in the cornering force it asks for, not in slip: a tyre gives most of its grip in the first few degrees, so a
  // straight mapping would twitch; and at speed a hand's full travel asks for less
  const reach = Math.abs(ask.wheel) * handShare(v);
  const slip = Math.tan(Math.asin(Math.min(0.985, reach)) / SHAPE) / STIFF + (reach > 0.985 ? PEAK * (REACH - 0.9) : 0);
  const hand = -Math.sign(ask.wheel) * (slip + reach * natural * (1 - CATCH));
  const wanted = Math.min(LOCK, Math.max(-LOCK, hand + CATCH * toFront));
  car.delta += (wanted - car.delta) * (1 - Math.exp(-HAND_RATE * dt * (1 + 6 / (1 + v * 0.08))));

  // along the car: the engine through the rears, the brakes on both
  const braking = ask.brake * brakeCapability(v);
  let power = ask.throttle * ask.drive * (ask.brake > 0.05 ? 0 : 1);
  const rearHold = rear * 1.12;
  car.spinUp = over((power - rearHold * 0.92) / (rearHold * 0.5));
  power = Math.min(power, rearHold * TC) * (1 - TC_SLIDE * car.rear);
  const bias = Math.min(0.8, frontShare + BRAKE_LEAD);
  const frontBrake = Math.min(braking * bias, front * 1.12);
  const rearBrake = Math.min(braking * (1 - bias), rear * 0.62);

  // what a tyre spends on stopping or driving it cannot spend on turning
  const frontUse = Math.min(0.9, frontBrake / (front * 1.25));
  const rearUse = Math.min(ask.brake > 0.05 ? 0.55 : 0.82, (power + rearBrake) / (rearHold * 1.2));
  const frontSlip = car.delta - toFront;
  const rearSlip = -toRear;
  const fy = front * Math.sqrt(1 - frontUse * frontUse) * curve(frontSlip);
  const ry = rear * Math.sqrt(1 - rearUse * rearUse) * curve(rearSlip);
  car.front = over((Math.abs(frontSlip) - PEAK * 1.05) / (PEAK * 1.6));
  car.rear = over((Math.abs(rearSlip) - PEAK * 0.95) / (PEAK * 1.8));
  car.lock = ask.brake > 0.9 && v > 8 ? over((frontUse - 0.8) * 4) * (0.35 + 0.65 * over(Math.abs(frontSlip) / PEAK)) : 0;

  const c = Math.cos(car.delta);
  const s = Math.sin(car.delta);
  const ax = power - rearBrake - frontBrake * c - fy * s - ask.drag;
  const ay = fy * c - frontBrake * s + ry;
  const turn = (TO_FRONT * (fy * c - frontBrake * s) - TO_REAR * ry) / GYRATION2;

  const slow = over((SLOW - v) / SLOW);
  car.vx = Math.max(0, car.vx + (ax + car.vy * car.yaw) * dt);
  car.vy += (ay - car.vx * car.yaw) * dt;
  const slide = Math.atan2(car.vy, v);
  const loose = over((Math.abs(slide) - SLIDE.from) / (SLIDE.to - SLIDE.from)) * over((v - SLIDE.slow) / SLIDE.span);
  // a nose turning left of where the car goes slides it to its right: that is the turn that makes the slide bigger
  car.yaw += turn * (turn * slide < 0 ? 1 - loose : 1) * dt;
  car.yaw += Math.sign(slide) * loose * SLIDE.back * dt;
  car.yaw -= car.yaw * YAW_CALM * dt * (1 - over(Math.abs(ask.wheel)) * 0.6);
  const most = (whole * YAW_ROOM) / v + 0.06;
  if (Math.abs(car.yaw) > most) car.yaw -= (car.yaw - Math.sign(car.yaw) * most) * Math.min(1, YAW_HOLD * dt);
  // crawling, tyre forces ring at any step length: ease onto the arc the wheels point along
  if (slow > 0) {
    const roll = 1 - Math.exp(-slow * 18 * dt);
    const arc = (car.vx * Math.tan(car.delta)) / BASE;
    car.yaw += (arc - car.yaw) * roll;
    car.vy += (arc * TO_REAR - car.vy) * roll;
  }
  out.ax = ax;
  out.ay = ay;
};
