// The rail model of gdd 5, kept for v3: the car rides the track tables at an offset d, the controls own speed and a
// steering target, and a real grip limit runs an overspeeding car wide toward the outer wall. v3 section 5 adds a per
// car power and drag, the battery with boost and harvesting, active aero, the tow and dirty air the field writes, and
// the spin after a heavy hit. One call is one fixed step; nothing allocates: no double is passed to or returned from a
// call V8 may not inline, since that boxes it on the heap, and ternaries only ever pick between small integers, since
// Chrome boxes a double that merges with one (notes/game.md).
import { Euler, Quaternion, Vector3 } from 'three';
import type { ICarSnapshot, ICarState, ITrack, ITrackSample } from '../contracts';
import { createFree, stepFree, type IFreeAsk } from './handling';
import { createGearbox, RPM_IDLE, selectGear, shiftGears } from './gearbox';
import { accel, AERO_DRAG, BOOST_POWER, DRAG, DRIVE_POWER, driveAt, dragAt, G, gripLimit, TOW_DRAG } from './limits';

/** What sets one car apart from another. */
export interface IVehicleSpec {
  readonly power: number; // share of DRIVE_POWER
  readonly drag: number; // share of DRAG
}

/** What the driver asks of the car this step, after every assist. */
export interface IPedals {
  throttle: number; // 0..1
  brake: number; // 0..1
  drive: number; // share of the engine's push, below 1 only during a slow launch (gdd 8.2)
  target: number; // steering target d, left positive
  targetRate: number; // m/s the target moves at, fed forward so the car does not trail a moving line
  targetAccel: number; // m/s², fed forward likewise
  boost: boolean; // deploy the battery while it holds charge
  kick?: number; // times the battery's power: a ring just taken
  free?: boolean; // Real: wheel turns the front wheels and target is ignored
  wheel?: number; // -1 full left to 1 full right
  offLine: boolean; // a swerve: the target sits more than 2 m across from the car, which keeps the aero closed
  steered?: boolean; // the player's hands moved the target in the last few seconds: rivals answer a move, not a car parked off the line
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

/** The air around the car, written by the field after every step for the next one. */
export interface IAir {
  dirty: number; // 0..1, the share of the dirty air grip loss
}

export interface IVehicle {
  readonly car: ICarState;
  readonly prev: ICarSnapshot;
  readonly spec: IVehicleSpec;
  readonly events: IVehicleEvents;
  readonly motion: IMotion;
  readonly air: IAir;
  readonly roadPerS: number; // metres of centreline per metre of s
  place(s: number, d: number, speed: number): void;
  step(pedals: Readonly<IPedals>, dt: number): void;
  /** Contact moved car.s, car.d or car.distance: wraps s, keeps d inside the barriers, reads the road and poses again. */
  settle(): void;
  /** Playback only: the car stands this far off the road's heading. */
  turn(angle: number): void;
  /** Contact raised car.spin01: the speed loss and the frozen steering start now. */
  spin(): void;
}

export const HALF_WIDTH = 0.95; // the car is 1.9 m across
export const CENTRE_MARGIN = 1.1; // the centre stays this far inside a barrier: 0.15 m of air at the closest (gdd 5.1)
export const OPEN_K = 1 / 190; // 1/m: a road that bends less than this is open: a car may leave its line there, and boost
export const REACH_MARGIN = 1.2; // steering targets stay this far inside: full lock leaves 0.25 m to the barrier
export const ENERGY_START = 0.8;
const SPRING_SLOW = 9; // rad/s up to 60 km/h
const SPRING_FAST = 5.5; // rad/s at 300 km/h
const SPRING_FROM = 60 / 3.6;
const SPRING_SPAN = 300 / 3.6 - SPRING_FROM;
// gdd 5.2 caps lateral speed at v tan 12°, yet a committed racing line can cross the road at up to 29°: a heading cap
// of 35° lets the car follow it, grip does the rest
const HEADING_CAP_SIN = Math.sin((35 * Math.PI) / 180);
// off the line a car points down the road: it turns across it no further than a few degrees until it is moving, unless the
// racing line itself does
const HEADING_SLOW = { sin: Math.sin((5 * Math.PI) / 180), from: 5, over: 27, line: 1.3 };
const SCRUB = 0.35; // speed lost per m/s² of grip excess, per second
const SLIP_SPAN = 0.3; // excess at which slip reads 1, as a share of the limit
const IMPACT_FROM = 1; // m/s into the barrier: below this it is a scrape
const IMPACT_LOSS = 0.06; // speed share lost per m/s of impact
const IMPACT_KEEP = 0.6;
const CRASH_SCRUB = { tap: 0.5, crash: 0.07 }; // Real: m/s lost along the barrier per m/s into it, and per that squared
const CRASH_LEFT = 1.5;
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
const BOOST_DRAIN = 0.22; // battery share per second: about 3.6 s from full
const BOOST_MIN = 0.02;
const BOOST_THROTTLE = 0.5;
const OVERTAKE_EXTRA = 0.5; // overtake mode adds this share of boost power
const HARVEST_BRAKE = 0.12; // per second at full brake
const HARVEST_LIFT = 0.03; // per second lifted off above 100 km/h
const HARVEST_LIFT_SPEED = 100 / 3.6;
const LIFT_THROTTLE = 0.05;
const AERO_SPEED = 150 / 3.6;
const AERO_OPEN_S = 0.4;
const AERO_CLOSE_S = 0.2;
const AERO_OPEN_THROTTLE = 0.9;
const AERO_HOLD_THROTTLE = 0.5; // once open, a part lift keeps it open so the flaps never flicker on a scroll
const NO_BRAKE = 0.01;
const DIRTY_GRIP = 0.04;
const SPIN_S = 1; // the speed loss of a spin lasts this long
const SPIN_LOG_KEEP = Math.log(0.6); // and leaves 60 percent of the speed
const SPIN_DECAY = 0.8; // spin01 per second
const WOBBLE_RAD = 0.35; // yaw swing at spin01 1
const WOBBLE_RATE = TWO_PI * 1.6;
const LOST_RAD = 1.1;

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

/** Every field of a car at rest; the field spreads it into its racers, so all twelve share one shape. */
export const createCarState = (): ICarState => ({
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
  tyres: new Float32Array(4),
  pushing: false,
  onKerb: false,
  kerbSide: 0,
  wallContact: false,
  wallGap: 4,
  trauma: 0,
  distance: 0,
  energy01: ENERGY_START,
  boosting: false,
  overtakeMode: false,
  tow01: 0,
  aero01: 0,
  harvesting: false,
  impact: 0,
  impactSide: 0,
  spin01: 0,
});

const roadPerSCache = new WeakMap<ITrack, number>();

/** Metres of centreline per metre of s, measured on the tables once per track. */
const measureRoadPerS = (track: ITrack) => {
  const cached = roadPerSCache.get(track);
  if (cached !== undefined) return cached;
  const { x, z, count } = track.tables;
  let road = 0;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    road += Math.hypot(x[j] - x[i], z[j] - z[i]);
  }
  const ratio = road / track.length;
  roadPerSCache.set(track, ratio);
  return ratio;
};

export const createVehicle = (track: ITrack, spec: IVehicleSpec, car: ICarState = createCarState()): IVehicle => {
  const { length, tables } = track;
  const { x, y, z, heading, curvature, grade, edgeLeft, edgeRight, wallLeft, wallRight, grip, kerbLeft, kerbRight, straight, count } = tables;
  const last = count - 1;
  const lastCell = length - last; // the final cell runs from s = count - 1 to the line, shorter than 1 m
  const prev = createSnapshot();
  const events: IVehicleEvents = { impact: 0, scrape: false, kerb: false, shift: false };
  const motion: IMotion = { sRate: 0, sAccel: 0 };
  const air: IAir = { dirty: 0 };
  const box = createGearbox();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const roadPerS = measureRoadPerS(track);
  const latch = { scraping: false, kerbing: false };
  const free = createFree();
  const force = { ax: 0, ay: 0 };
  const ask: IFreeAsk = { wheel: 0, throttle: 0, brake: 0, drive: 0, drag: 0, grip: 1, dirty: 0, curvature: 0 };
  const seen = { vd: 0, speed: 0 }; // what the free car left on car, so a contact's push since then is felt

  /** The free car picks up where the rails left it. */
  const release = () => {
    free.on = true;
    free.angle = car.yaw - road.heading;
    free.angle -= 2 * Math.PI * Math.round(free.angle / (2 * Math.PI));
    const drift = Math.asin(Math.min(1, Math.max(-1, car.vd / Math.max(1, car.speed)))) - free.angle;
    free.vx = car.speed * Math.cos(drift);
    free.vy = car.speed * Math.sin(drift);
    free.yaw = car.speed * road.curvature;
    free.delta = car.steer;
    force.ax = force.ay = 0;
    seen.vd = car.vd;
    seen.speed = car.speed;
  };

  /** Contact with another car since the last step moved car.vd and car.speed: the same push on the free car. */
  const feel = () => {
    const push = car.vd - seen.vd;
    if (push !== 0) {
      free.vy += push * Math.cos(free.angle);
      free.vx += push * Math.sin(free.angle);
    }
    if (car.speed !== seen.speed && seen.speed > 0.5) {
      const share = car.speed / seen.speed;
      free.vx *= share;
      free.vy *= share;
    }
    if (car.spin01 > 0.9 && Math.abs(free.yaw) < 2) free.yaw += car.impactSide >= 0 ? -2.4 : 2.4;
  };
  const spinState = { left: 0, target: 0, phase: 0 };
  const lateral = { path: 0, ad: 0 }; // the side force asked by the road's bend and by the driver, m/s²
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

  /** Keeps the centre inside the barriers; true when it had to. */
  const clampToWalls = () => {
    const left = road.wallLeft - CENTRE_MARGIN;
    const right = road.wallRight - CENTRE_MARGIN;
    if (car.d > left) car.d = left;
    else if (car.d < -right) car.d = -right;
    car.wallGap = Math.min(road.wallLeft - car.d, road.wallRight + car.d) - HALF_WIDTH;
  };

  return {
    car,
    prev,
    spec,
    events,
    motion,
    air,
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
      car.onKerb = false;
      car.kerbSide = 0;
      car.energy01 = ENERGY_START;
      car.boosting = false;
      car.overtakeMode = false;
      car.tow01 = 0;
      car.aero01 = 0;
      car.harvesting = false;
      car.impact = 0;
      car.impactSide = 0;
      car.spin01 = 0;
      air.dirty = 0;
      spinState.left = 0;
      free.on = false;
      car.tyres.fill(0);
      clampToWalls();
      selectGear(box, speed);
      car.gear = box.gear;
      car.rpm = box.rpm;
      motion.sRate = speed / ((1 - road.curvature * car.d) * roadPerS);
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
      car.impact = 0;
      car.impactSide = 0;
      const v0 = car.speed;
      const k = road.curvature;
      const spinning = spinState.left > 0 ? 1 : 0;
      const frozen = car.spin01 > 0 ? 1 : 0;

      // longitudinal: a spinning car coasts; boost and the battery; aero and tow cut the drag
      const throttle = pedals.throttle * (pedals.brake > 0.05 ? 0 : 1) * (1 - spinning);
      const brake = pedals.brake;
      car.throttle = throttle;
      car.brake = brake;
      // one rule everywhere: boost works wherever the road is open and ends at the bend
      const boosting = pedals.boost && Math.abs(curvature[road.cell]) < OPEN_K && car.energy01 > BOOST_MIN && throttle > BOOST_THROTTLE;
      const boost = boosting ? 1 : 0;
      const overtake = car.overtakeMode ? 1 : 0;
      car.boosting = boosting;
      const held = car.aero01 > 0 ? 1 : 0;
      const enough = throttle > AERO_OPEN_THROTTLE - (AERO_OPEN_THROTTLE - AERO_HOLD_THROTTLE) * held;
      if (enough && straight[road.cell] === 1 && v0 > AERO_SPEED && brake < NO_BRAKE && !pedals.offLine) {
        car.aero01 = Math.min(1, car.aero01 + dt / AERO_OPEN_S);
      } else car.aero01 = Math.max(0, car.aero01 - dt / AERO_CLOSE_S);
      const power = DRIVE_POWER * spec.power;
      const battery = BOOST_POWER * boost * (pedals.kick ?? 1) * (1 + OVERTAKE_EXTRA * overtake);
      const drag = DRAG * spec.drag * (1 - (1 - AERO_DRAG) * car.aero01) * (1 - TOW_DRAG * car.tow01);
      let v = Math.max(0, v0 + accel(v0, throttle, brake, pedals.drive, power, battery, drag) * dt);
      v *= 1 - spinning * (1 - Math.exp(SPIN_LOG_KEEP * dt));
      const braking = brake > NO_BRAKE ? 1 : 0;
      const lifting = braking === 0 && throttle < LIFT_THROTTLE && v0 > HARVEST_LIFT_SPEED ? 1 : 0;
      const harvest = HARVEST_BRAKE * brake * braking + HARVEST_LIFT * lifting;
      car.energy01 = Math.min(1, Math.max(0, car.energy01 + (harvest - BOOST_DRAIN * boost) * dt));
      car.harvesting = harvest > 0 && car.energy01 < 1;

      if (pedals.free) {
        // Real: forces on two axles, then the car's own motion turned into the road's terms
        if (!free.on) release();
        else feel();
        ask.wheel = pedals.wheel ?? 0;
        ask.throttle = throttle;
        ask.brake = brake;
        ask.drive = driveAt(v0, power, battery) * pedals.drive;
        ask.drag = dragAt(v0, throttle, drag);
        ask.grip = road.grip;
        ask.dirty = DIRTY_GRIP * air.dirty;
        stepFree(free, ask, dt, force);
        const ca = Math.cos(free.angle);
        const sa = Math.sin(free.angle);
        v = Math.hypot(free.vx, free.vy);
        car.vd = free.vx * sa + free.vy * ca;
        car.d += car.vd * dt;
        lateral.path = 0;
        lateral.ad = force.ay;
        car.slip = Math.min(1, Math.max(free.front * 0.8, free.rear));
        const tyres = car.tyres;
        tyres[0] = tyres[1] = Math.max(free.front * 0.55, free.lock);
        tyres[2] = tyres[3] = Math.max(free.rear, free.spinUp * 0.8);
      } else {
        free.on = false;
        // lateral: a critically damped spring toward the target (frozen through a spin), then the grip limit
        const target = pedals.target + (spinState.target - pedals.target) * frozen;
        const targetRate = pedals.targetRate * (1 - frozen);
        const targetAccel = pedals.targetAccel * (1 - frozen);
        const w = SPRING_SLOW - (SPRING_SLOW - SPRING_FAST) * Math.min(1, Math.max(0, (v0 - SPRING_FROM) / SPRING_SPAN));
        const wanted = w * w * (target - car.d) + 2 * w * (targetRate - car.vd) + targetAccel;
        const sigma = 1 - k * car.d; // below 1 on the inside of a bend: the inside is shorter
        const along2 = Math.max(0, v0 * v0 - car.vd * car.vd);
        const aPath = (along2 * k) / sigma;
        const aMax = gripLimit(v0, road.grip) * (1 - DIRTY_GRIP * air.dirty);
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
        const pace = Math.min(1, Math.max(0, (v0 - HEADING_SLOW.from) / HEADING_SLOW.over));
        const turned = HEADING_SLOW.sin + (HEADING_CAP_SIN - HEADING_SLOW.sin) * pace * pace * (3 - 2 * pace);
        const vdMax = Math.min(v0 * HEADING_CAP_SIN, Math.max(v0 * turned, HEADING_SLOW.line * Math.abs(targetRate)));
        car.vd = Math.min(vdMax, Math.max(-vdMax, car.vd + ad * dt));
        car.d += car.vd * dt;
        lateral.path = aPath;
        lateral.ad = ad;
        // the rails know only how far past the grip the car was asked to go; the marks follow from that
        const tyres = car.tyres;
        const spinUp = throttle > 0.9 && v0 < 18 ? (1 - v0 / 18) * 0.7 : 0;
        const lock = brake > 0.92 && v0 > 6 && v0 < 42 ? 0.34 : 0;
        tyres[0] = tyres[1] = Math.max(car.slip * 0.8, lock, car.spin01);
        tyres[2] = tyres[3] = Math.max(car.slip * 0.7, spinUp, car.spin01);
      }

      // barriers (gdd 5.6): a hard hit keeps at least 60 percent of the speed, a soft one scrapes along
      const left = road.wallLeft - CENTRE_MARGIN;
      const right = road.wallRight - CENTRE_MARGIN;
      car.wallContact = car.d > left || car.d < -right;
      if (car.wallContact) {
        const into = Math.abs(car.vd);
        car.d = car.d > left ? left : -right;
        if (into >= IMPACT_FROM) {
          // Real: what is left runs along the barrier, less what a hit that hard takes off it: a tap costs little, a crash
          // nearly everything, so crashing never beats braking
          if (pedals.free) v = Math.max(CRASH_LEFT, into * BOUNCE, Math.sqrt(Math.max(0, v * v - into * into)) - (CRASH_SCRUB.tap + CRASH_SCRUB.crash * into) * into);
          else v *= Math.max(IMPACT_KEEP, 1 - IMPACT_LOSS * into);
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
      if (pedals.free && car.wallContact) {
        // the barrier turns the nose along itself and takes the sideways speed
        const keep = v / Math.max(0.5, Math.hypot(free.vx, free.vy));
        free.angle *= 0.55;
        const ca = Math.cos(free.angle);
        const sa = Math.sin(free.angle);
        const alongWall = Math.sqrt(Math.max(0, v * v - car.vd * car.vd));
        free.vx = alongWall * ca + car.vd * sa;
        free.vy = car.vd * ca - alongWall * sa;
        free.yaw *= 0.4 * keep;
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
      const along = pedals.free ? Math.max(0, free.vx * Math.cos(free.angle) - free.vy * Math.sin(free.angle)) : Math.sqrt(Math.max(0, v * v - car.vd * car.vd));
      const sRate = along / ((1 - k * car.d) * roadPerS);
      motion.sAccel = (sRate - motion.sRate) / dt;
      motion.sRate = sRate;
      const s = car.s + sRate * dt; // sRate is never negative, so one lap length at most wraps it
      car.s = s >= length ? s - length : s;
      car.distance += sRate * dt;
      car.accelLong = (v - v0) / dt;
      car.accelLat = lateral.path + lateral.ad;
      car.speed = v;
      readRoad();
      if (spinState.left > 0) spinState.left -= dt;
      car.spin01 = Math.max(0, car.spin01 - SPIN_DECAY * dt);
      spinState.phase = (spinState.phase + WOBBLE_RATE * dt) % TWO_PI;
      if (pedals.free) {
        // the road turns under the car as it moves along
        free.angle += (free.yaw - k * sRate * roadPerS) * dt;
        free.angle -= 2 * Math.PI * Math.round(free.angle / (2 * Math.PI));
        // facing the wrong way the tyres would leave it there: past a quarter turn the car is helped round
        const lost = Math.abs(free.angle) - LOST_RAD;
        if (lost > 0) free.yaw -= Math.sign(free.angle) * (lost * 14 + 2) * dt;
        car.yaw = road.heading + free.angle;
        seen.vd = car.vd;
        seen.speed = v;
      } else car.yaw = road.heading + Math.atan2(car.vd, Math.max(along, 0.1)) + WOBBLE_RAD * car.spin01 * Math.sin(spinState.phase);

      events.shift = shiftGears(box, car, v < v0, dt);
      car.gear = box.gear;
      car.rpm = box.rpm;

      // gdd 5.9: road wheel angle from the path the car is really on, plus a little understeer
      const kPath = car.accelLat / Math.max(v0 * v0, 1);
      const wheel = pedals.free ? free.delta : Math.min(STEER_MAX, Math.max(-STEER_MAX, Math.atan(WHEELBASE * kPath) + (STEER_PER_G * car.accelLat) / G));
      car.steer += (wheel - car.steer) * (1 - Math.exp(-dt / STEER_TAU));
      for (let i = 0; i < 4; i++) {
        // the inside wheels roll a shorter path through a bend
        const rolled = (v * Math.max(0, 1 - kPath * HALF_TRACKS[i]) * dt) / WHEEL_RADII[i];
        car.wheelSpin[i] = (car.wheelSpin[i] + rolled) % TWO_PI;
      }
      car.trauma = Math.max(0, car.trauma - TRAUMA_DECAY * dt);
      pose();
    },
    settle() {
      const s = car.s;
      if (s >= length) car.s = s - length;
      else if (s < 0) car.s = s + length;
      readRoad();
      clampToWalls();
      pose();
    },
    turn(angle) {
      car.yaw = road.heading + angle;
      pose();
      copySnapshot(car, prev);
    },
    spin() {
      spinState.left = SPIN_S;
      spinState.target = car.d;
      spinState.phase = 0;
    },
  };
};
