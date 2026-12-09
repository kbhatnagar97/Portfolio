// The rail model of gdd 5: the car rides the track tables at an offset d, the controls own speed and a steering target,
// and a real grip limit runs an overspeeding car wide toward the outer wall. One call is one fixed step; nothing allocates:
// no double is passed to or returned from a call V8 may not inline, since that boxes it on the heap.
import { Euler, Quaternion, Vector3 } from 'three';
import type { ICarSnapshot, ICarState, ITrack, ITrackSample } from '../contracts';
import { createGearbox, RPM_IDLE, selectGear, shiftGears } from './gearbox';
import { accel, G, gripLimit } from './limits';

/** What the controls ask of the car this step, after every assist. */
export interface IPedals {
  throttle: number; // 0..1
  brake: number; // 0..1
  drive: number; // share of the engine's push, below 1 only during a slow launch (gdd 8.2)
  target: number; // steering target d, left positive
  targetRate: number; // m/s the target moves at, fed forward so the car does not trail a moving line
  targetAccel: number; // m/s², fed forward likewise
}

/** What happened in the last step, for the rules and their events. */
export interface IVehicleEvents {
  impact: number; // speed into the barrier at a contact, 0 when none
  scrape: boolean; // a scrape began
  kerb: boolean; // a kerb strike began above 80 km/h
  shift: boolean;
}

/** How fast s moves, for targets that ride the racing line. */
export interface IMotion {
  sRate: number; // ds/dt
  sAccel: number; // its change per second
}

export interface IVehicle {
  readonly car: ICarState;
  readonly prev: ICarSnapshot;
  readonly events: IVehicleEvents;
  readonly motion: IMotion;
  readonly roadPerS: number; // metres of centreline per metre of s, 0.9902 (notes/track.md)
  place(s: number, d: number, speed: number): void;
  step(pedals: Readonly<IPedals>, dt: number): void;
}

export const HALF_WIDTH = 0.95; // the car is 1.9 m across
export const CENTRE_MARGIN = 1.1; // the centre stays this far inside a barrier: 0.15 m of air at the closest (gdd 5.1)
export const REACH_MARGIN = 1.2; // steering targets stay this far inside: full lock leaves 0.25 m, inside the kiss band
const SPRING_SLOW = 9; // rad/s up to 60 km/h
const SPRING_FAST = 5.5; // rad/s at 300 km/h
const SPRING_FROM = 60 / 3.6;
const SPRING_SPAN = 300 / 3.6 - SPRING_FROM;
// gdd 5.2 caps lateral speed at min(6 m/s, v tan 12°), yet the committed line crosses the road at up to 29° through
// Sainte Dévote and needs 20 m/s at the Swimming Pool: a heading cap of 35° lets the car follow it, grip does the rest
const HEADING_CAP_SIN = Math.sin((35 * Math.PI) / 180);
const SCRUB = 0.35; // speed lost per m/s² of grip excess, per second
const SLIP_SPAN = 0.3; // excess at which slip reads 1, as a share of the limit
const IMPACT_FROM = 1; // m/s into the barrier: below this it is a scrape
const IMPACT_LOSS = 0.06; // speed share lost per m/s of impact
const IMPACT_KEEP = 0.6;
const BOUNCE = 0.25;
const SCRAPE_DECEL = 4;
const TRAUMA_DECAY = 1.2;
const TRAUMA_IMPACT = 0.1; // per m/s, between 0.25 and 0.8
const TRAUMA_SCRAPE = 0.25;
const TRAUMA_KERB = 0.1;
const TRAUMA_KERB_CAP = 0.35; // kerbs alone never shake harder
const KERB_WIDTH = 0.9;
const KERB_ON = 0.3; // metres of tyre on the kerb that count as a strike
const KERB_EVENT_SPEED = 80 / 3.6;
const STEER_TAU = 0.06;
const STEER_MAX = (22 * Math.PI) / 180;
const STEER_PER_G = (0.25 * Math.PI) / 180;
const WHEELBASE = 3.4;
const HALF_TRACKS = Float64Array.of(0.81, -0.81, 0.7625, -0.7625); // FL FR RL RR, left positive
const WHEEL_RADII = Float64Array.of(0.3525, 0.3525, 0.355, 0.355);
const TWO_PI = Math.PI * 2;

export const createTrackSample = (): ITrackSample => ({
  s: 0,
  position: new Vector3(),
  tangent: new Vector3(),
  left: new Vector3(),
  up: new Vector3(),
  heading: 0,
  curvature: 0,
  grade: 0,
  edgeLeft: 0,
  edgeRight: 0,
  wallLeft: 0,
  wallRight: 0,
  line: 0,
  grip: 1,
  sector: 0,
});

export const createSnapshot = (): ICarSnapshot => ({
  position: new Vector3(),
  quaternion: new Quaternion(),
  steer: 0,
  wheelSpin: new Float32Array(4),
  s: 0,
  d: 0,
  speed: 0,
});

/** Copies a step's pose: the views blend two of them. */
export const copySnapshot = (from: Readonly<ICarSnapshot>, to: ICarSnapshot) => {
  to.position.copy(from.position);
  to.quaternion.copy(from.quaternion);
  to.steer = from.steer;
  to.wheelSpin.set(from.wheelSpin);
  to.s = from.s;
  to.d = from.d;
  to.speed = from.speed;
};

const createCarState = (): ICarState => ({
  ...createSnapshot(),
  vd: 0,
  yaw: 0,
  accelLong: 0,
  accelLat: 0,
  rpm: RPM_IDLE,
  gear: 0,
  throttle: 0,
  brake: 0,
  charge: 0,
  slip: 0,
  pushing: false,
  onKerb: false,
  kerbSide: 0,
  wallContact: false,
  wallGap: 4,
  trauma: 0,
  distance: 0,
});

/** Metres of centreline per metre of s, measured on the tables. */
const measureRoadPerS = (track: ITrack) => {
  const { x, z, count } = track.tables;
  let road = 0;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    road += Math.hypot(x[j] - x[i], z[j] - z[i]);
  }
  return road / track.length;
};

export const createVehicle = (track: ITrack): IVehicle => {
  const { length, tables } = track;
  const { x, y, z, heading, curvature, grade, edgeLeft, edgeRight, wallLeft, wallRight, grip, kerbLeft, kerbRight, count } = tables;
  const last = count - 1;
  const lastCell = length - last; // the final cell runs from s = count - 1 to the line, shorter than 1 m
  const car = createCarState();
  const prev = createSnapshot();
  const events: IVehicleEvents = { impact: 0, scrape: false, kerb: false, shift: false };
  const motion: IMotion = { sRate: 0, sAccel: 0 };
  const box = createGearbox();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const roadPerS = measureRoadPerS(track);
  const latch = { scraping: false, kerbing: false };
  // the tables under car.s, as track.sample reads them (called with car.s, it would box it): read whenever s moves, so
  // at the start of a step they already describe where the car is
  const road = { cell: 0, x: 0, y: 0, z: 0, heading: 0, curvature: 0, grade: 0, edgeLeft: 0, edgeRight: 0, wallLeft: 0, wallRight: 0, grip: 1 };

  const readRoad = () => {
    const s = car.s;
    const i = s < last ? Math.floor(s) : last;
    const j = i === last ? 0 : i + 1;
    const f = (s - i) / (i === last ? lastCell : 1);
    let dh = heading[j] - heading[i];
    if (dh > Math.PI) dh -= 2 * Math.PI;
    else if (dh < -Math.PI) dh += 2 * Math.PI;
    road.cell = i;
    road.x = x[i] + (x[j] - x[i]) * f;
    road.y = y[i] + (y[j] - y[i]) * f;
    road.z = z[i] + (z[j] - z[i]) * f;
    road.heading = heading[i] + dh * f;
    road.curvature = curvature[i] + (curvature[j] - curvature[i]) * f;
    road.grade = grade[i] + (grade[j] - grade[i]) * f;
    road.edgeLeft = edgeLeft[i] + (edgeLeft[j] - edgeLeft[i]) * f;
    road.edgeRight = edgeRight[i] + (edgeRight[j] - edgeRight[i]) * f;
    road.wallLeft = wallLeft[i] + (wallLeft[j] - wallLeft[i]) * f;
    road.wallRight = wallRight[i] + (wallRight[j] - wallRight[i]) * f;
    road.grip = grip[i] + (grip[j] - grip[i]) * f;
  };

  /** The car's world pose from the road under it, as track.toWorld places (s, d). */
  const pose = () => {
    car.position.x = road.x - car.d * Math.cos(road.heading);
    car.position.y = road.y;
    car.position.z = road.z + car.d * Math.sin(road.heading);
    euler.set(Math.atan(road.grade), car.yaw, 0);
    car.quaternion.setFromEuler(euler);
  };

  return {
    car,
    prev,
    events,
    motion,
    roadPerS,
    place(s, d, speed) {
      car.s = track.wrap(s);
      readRoad();
      car.d = d;
      car.speed = speed;
      car.vd = 0;
      car.yaw = road.heading;
      car.accelLong = 0;
      car.accelLat = 0;
      car.steer = 0;
      car.slip = 0;
      car.trauma = 0;
      car.throttle = 0;
      car.brake = 0;
      car.wallContact = false;
      car.wallGap = Math.min(road.wallLeft - d, road.wallRight + d) - HALF_WIDTH;
      car.onKerb = false;
      car.kerbSide = 0;
      selectGear(box, speed);
      car.gear = box.gear;
      car.rpm = box.rpm;
      motion.sRate = speed / ((1 - road.curvature * d) * roadPerS);
      motion.sAccel = 0;
      latch.scraping = false;
      latch.kerbing = false;
      pose();
      copySnapshot(car, prev);
    },
    step(pedals, dt) {
      copySnapshot(car, prev);
      events.impact = 0;
      events.scrape = false;
      events.kerb = false;
      const v0 = car.speed;
      const k = road.curvature;

      // longitudinal
      // a gate, not a ternary on the double: Chrome boxes a value that merges with a small integer (notes/game.md)
      const throttle = pedals.throttle * (pedals.brake > 0.05 ? 0 : 1);
      car.throttle = throttle;
      car.brake = pedals.brake;
      let v = Math.max(0, v0 + accel(v0, throttle, pedals.brake, pedals.drive) * dt);

      // lateral: a critically damped spring toward the target, then the grip limit
      const w = SPRING_SLOW - (SPRING_SLOW - SPRING_FAST) * Math.min(1, Math.max(0, (v0 - SPRING_FROM) / SPRING_SPAN));
      const wanted = w * w * (pedals.target - car.d) + 2 * w * (pedals.targetRate - car.vd) + pedals.targetAccel;
      const sigma = 1 - k * car.d; // below 1 on the inside of a bend: the inside is shorter
      const along2 = Math.max(0, v0 * v0 - car.vd * car.vd);
      const aPath = (along2 * k) / sigma;
      const aMax = gripLimit(v0, road.grip);
      const aY = aPath + wanted;
      let ad = wanted;
      let asked = 0;
      if (aY > aMax || aY < -aMax) {
        ad = (aY > 0 ? aMax : -aMax) - aPath; // overspeed becomes an outward slide
        // tyres scrub for what they were really asked: a steering demand past the limit counts at the limit, else a
        // car stopped with a far target would scrub away all its drive and never move again
        asked = Math.abs(aPath + Math.min(aMax, Math.max(-aMax, wanted))) - aMax;
        if (asked < 0) asked = 0;
        v = Math.max(0, v - SCRUB * asked * dt);
      }
      car.slip = Math.min(1, Math.max(0, asked / (SLIP_SPAN * aMax)));
      const vdMax = v0 * HEADING_CAP_SIN;
      car.vd = Math.min(vdMax, Math.max(-vdMax, car.vd + ad * dt));
      car.d += car.vd * dt;

      // barriers (gdd 5.6): a hard hit keeps at least 60 percent of the speed, a soft one scrapes along
      const left = road.wallLeft - CENTRE_MARGIN;
      const right = road.wallRight - CENTRE_MARGIN;
      car.wallContact = car.d > left || car.d < -right;
      if (car.wallContact) {
        const into = Math.abs(car.vd);
        car.d = car.d > left ? left : -right;
        if (into >= IMPACT_FROM) {
          v *= Math.max(IMPACT_KEEP, 1 - IMPACT_LOSS * into);
          car.vd = -car.vd * BOUNCE;
          car.trauma = Math.min(1, car.trauma + Math.min(0.8, Math.max(0.25, TRAUMA_IMPACT * into)));
          events.impact = into;
        } else {
          car.vd = 0;
          v = Math.max(0, v - SCRAPE_DECEL * dt);
          car.trauma = Math.max(car.trauma, TRAUMA_SCRAPE);
          events.scrape = !latch.scraping;
        }
      }
      latch.scraping = car.wallContact && events.impact === 0;
      car.wallGap = Math.min(road.wallLeft - car.d, road.wallRight + car.d) - HALF_WIDTH;

      // kerbs (gdd 5.7): 0.9 m inside the edge line, struck when 0.3 m of tyre is on them
      const cell = road.cell;
      const onLeft = kerbLeft[cell] === 1 && car.d + HALF_WIDTH - (road.edgeLeft - KERB_WIDTH) >= KERB_ON;
      const onRight = kerbRight[cell] === 1 && HALF_WIDTH - car.d - (road.edgeRight - KERB_WIDTH) >= KERB_ON;
      car.onKerb = onLeft || onRight;
      car.kerbSide = onLeft ? 1 : onRight ? -1 : 0;
      if (car.onKerb && !latch.kerbing && v > KERB_EVENT_SPEED) {
        events.kerb = true;
        if (car.trauma < TRAUMA_KERB_CAP) car.trauma = Math.min(TRAUMA_KERB_CAP, car.trauma + TRAUMA_KERB);
      }
      latch.kerbing = car.onKerb;

      // along the track: speed is along the car's path, so crossing the road costs progress and the inside line pays
      const along = Math.sqrt(Math.max(0, v * v - car.vd * car.vd));
      const sRate = along / ((1 - k * car.d) * roadPerS);
      motion.sAccel = (sRate - motion.sRate) / dt;
      motion.sRate = sRate;
      const s = car.s + sRate * dt; // sRate is never negative, so one lap length at most wraps it
      car.s = s >= length ? s - length : s;
      car.distance += sRate * dt;
      car.accelLong = (v - v0) / dt;
      car.accelLat = aPath + ad;
      car.speed = v;
      readRoad();
      car.yaw = road.heading + Math.atan2(car.vd, Math.max(along, 0.1));

      events.shift = shiftGears(box, car, v < v0, dt);
      car.gear = box.gear;
      car.rpm = box.rpm;

      // gdd 5.9: road wheel angle from the path the car is really on, plus a little understeer
      const kPath = car.accelLat / Math.max(v0 * v0, 1);
      const wheel = Math.min(STEER_MAX, Math.max(-STEER_MAX, Math.atan(WHEELBASE * kPath) + (STEER_PER_G * car.accelLat) / G));
      car.steer += (wheel - car.steer) * (1 - Math.exp(-dt / STEER_TAU));
      for (let i = 0; i < 4; i++) {
        // the inside wheels roll a shorter path through a bend
        const rolled = (v * Math.max(0, 1 - kPath * HALF_TRACKS[i]) * dt) / WHEEL_RADII[i];
        car.wheelSpin[i] = (car.wheelSpin[i] + rolled) % TWO_PI;
      }
      car.trauma = Math.max(0, car.trauma - TRAUMA_DECAY * dt);
      pose();
    },
  };
};
