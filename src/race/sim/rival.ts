// The rival driver (v3 section 5): the v2 autopilot on the racing line at a per car share of the corner limit, with a
// seeded variation per corner and a seeded launch reaction, plus simple fair racecraft. It never rear ends, pulls out
// to pass a slower car on a straight when that side is clear, leaves room to a car alongside, makes at most one
// defensive move per straight, and gives a little way to the player's car once it pulls out alongside: passing is the
// fun of the game. Under Autodrive it drives the player's car and pulls out wherever no braking zone is near. It runs once per car per step and reads the
// traffic the field shares; numbers cross calls in objects only, as in sim/vehicle.ts.
import type { ICarState, ITrack } from '../contracts';
import { CAR_LENGTH, CAR_WIDTH } from './contact';
import type { IAssistQuery, ILine, ILinePoint } from './line';
import { REACH_MARGIN, type IPedals, type IVehicle } from './vehicle';

/** What every driver reads about the field: all twelve cars by id, and which of them take part this step. */
export interface ITraffic {
  readonly cars: readonly ICarState[];
  readonly active: Uint8Array;
  // by car id, d less the racing line's d at the car's s: lanes compare these, so two cars on one line share a lane
  // even where the line crosses the road
  readonly offset: Float32Array;
  readonly aim: Float32Array; // by car id, the steering target's lane likewise: where the car is moving to
  readonly player: number; // the car id a defensive move answers
  steered: boolean; // the player's own hands moved the car over in the last few seconds
}

/** Per metre lookups every driver shares, built once per track. */
export interface IRivalTables {
  readonly cornerAt: Int16Array; // the corner a car at this metre is in or approaching
  readonly zone: Uint8Array; // 1 inside the braking zone of a corner that needs brakes
  readonly exit: Uint8Array; // 1 in such a zone past its apex: Autodrive may start a pass on the way out
  readonly straightAt: Int16Array; // index into track.straights, run on to the next braking zone; -1 off them
  readonly inside: Int8Array; // per straight: 1 when the corner after it turns left, -1 right
}

/** Seconds since lights out, shared by every driver of the field: a number read from an object is never boxed. */
export interface IClock {
  raceS: number;
}

/** A steering target checked against the cars alongside; held is true when it had to stop short. */
export interface IRoom {
  target: number;
  lineD: number; // the racing line's d where the car is
  held: boolean;
}

export interface IRivalDriver {
  readonly pedals: IPedals;
  factor: number; // share of each corner's limit
  cap: number; // m/s, never faster: the cool down after the flag
  push: number; // share of the engine's push: the field's pace director eases it
  giveWay: boolean; // pulls off the line to let the player's car by: the field's pace director says when
  defends: boolean; // answers the player with a defensive move
  duel: boolean; // the pole car (v3 section 3a): covers the inside from further back and deploys in overtake mode
  boost: boolean; // would deploy the battery now: passing on a straight; Autodrive uses it
  eager: boolean; // starts a pass anywhere outside a braking zone, not only on a straight: Autodrive
  /** A new race: per corner variation from the seed, and the launch reaction in seconds. */
  reset(seed: number, reactionS: number): void;
  /** One step at clock.raceS. */
  drive(dt: number): IPedals;
}

const VARIATION = 0.01; // ± share of the factor per corner
const LANE_M = 2.0; // a car this close across is in the same lane
const ALONGSIDE_S = 6; // a car this close along s and ALONGSIDE_D across is alongside
const ALONGSIDE_D = 4;
const ROOM_M = 2.2; // the gap across a driver keeps to a car alongside
const FOLLOW_GAP = 10; // never rear ends: the gap, centre to centre, a follower settles at behind a slower car
const PULL_OUT_GAP = CAR_LENGTH + 1; // and behind the car it passes once its target has left that lane
const FOLLOW_GAIN = 0.25; // m/s slower than the car ahead per metre inside FOLLOW_GAP
const FOLLOW_DECEL = 15; // m/s² a closing car plans to shed its speed with on a straight
const FOLLOW_DECEL_BRAKING = 3; // and in a braking zone or behind a braking car
const NO_BRAKE = 0.01;
const BLOCKED_MS = 1;
const PASS_PULL_M = 12; // a slower car this close ahead on a straight starts a pass, further the faster it closes
const PASS_PULL_S = 1;
const PASS_SLOWER = 0.3; // m/s
const PASS_OFFSET = 2.4; // across from the car being passed
const PASS_CLEAR_M = 8; // ahead of it by this much, the pass is done
const LANE_LOOK_M = 20; // the lane a pass moves into is clear of slower cars this far ahead
const DEFEND_LOOK_M = 15;
const DUEL_LOOK_M = 60; // the duel car covers the inside as soon as the player is this close behind, wherever it sits
const DEFEND_FROM_M = 30; // into the straight: a car that pulled out at its start has committed and is let go
const SITTING_M = 0.5; // a player whose target is this close to its lane sits in the tow
const DEFEND_EDGE = 1.0; // the defensive line stays this far inside the reach
const OFFSET_RATE = 4; // m/s the target moves across the road at most
const OFFSET_SLOW = { still: 0.1, share: 0.14 }; // and no more than this and this share of the car's speed: off the grid it goes forward first
const EDGE_DECEL = 12; // m/s² a target heading for the reach slows at, so the car stops short of the barrier
const EDGE_OFFSET_M = 0.5; // only a target this far off the line toward that reach: the line itself stays clear of it
const UNLIMITED_M = 1e6;
const SWERVE_M = 2; // a target this far across from the car is a swerve: the aero closes
const FLAT_OUT = 300 / 3.6; // m/s: a corner whose line is never slower is a kink
const ASSIST_BRAKE_SPAN = 3; // m/s over the allowed speed that asks for full brakes
const YIELD = 0.06; // share of the corner limit a rival gives up while the player's car pulls out beside it
const YIELD_LOOK_M = 12; // or closing on it from this far behind
const YIELD_AIM_M = 1; // the player's steering target this far off the line: it is pulling out, not just following
const EAGER_PULL_M = 25; // Autodrive starts a pass on a slower car this close ahead
const GIVE_WAY_M = 3.4; // off the line, clear of a player's car riding it

const LINE = 0;
const PASS = 1;
const DEFEND = 2;
const GIVE = 3;

/** mulberry32: a small seeded generator, the same race every time for the same seed. */
export const seeded = (seed: number) => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const buildRivalTables = (track: ITrack, line: ILine): IRivalTables => {
  const { count } = track.tables;
  const { corners, straights } = track;
  const cornerAt = new Int16Array(count);
  const zone = new Uint8Array(count);
  const exit = new Uint8Array(count);
  const straightAt = new Int16Array(count).fill(-1);
  // a kink taken flat out has no braking zone: a pass runs on through it
  const braking = corners.map((corner) => {
    let slowest = Infinity;
    const span = track.wrap(corner.zoneTo - corner.zoneFrom);
    for (let m = 0; m <= span; m++) slowest = Math.min(slowest, line.limit[Math.floor(track.wrap(corner.zoneFrom + m)) % count]);
    return slowest < FLAT_OUT;
  });
  for (let i = 0; i < count; i++) {
    let best = 0;
    let nearest = Infinity;
    corners.forEach((corner, c) => {
      const ahead = track.wrap(corner.zoneTo - i);
      if (ahead < nearest) {
        nearest = ahead;
        best = c;
      }
      if (!braking[c] || track.wrap(i - corner.zoneFrom) > track.wrap(corner.zoneTo - corner.zoneFrom)) return;
      zone[i] = 1;
      // 1 past this corner's apex, 2 before it: on the way in to another corner, the metre is no way out
      const apex = corner.apexS ?? corner.markerS;
      exit[i] |= track.wrap(i - apex) <= track.wrap(corner.zoneTo - apex) ? 1 : 2;
    });
    cornerAt[i] = best;
  }
  // a straight runs on through flat out kinks to the next braking zone, so the run to the first corner after the grid is
  // one too
  const end = Int32Array.from(straights, (straight, k) => {
    const from = Math.floor(track.wrap(straight.from)) % count;
    const span = track.wrap(straight.to - straight.from);
    let m = 0;
    for (; m < count; m++) {
      const i = (from + m) % count;
      if (zone[i] === 1 || (m >= span && straightAt[i] >= 0)) break;
      straightAt[i] = k;
    }
    return (from + m) % count;
  });
  const inside = Int8Array.from(straights, (_, k) => {
    const corner = corners[cornerAt[end[k]]];
    const at = Math.floor(track.wrap(corner.apexS ?? corner.markerS)) % count;
    return line.kLine[at] >= 0 ? 1 : -1;
  });
  for (let i = 0; i < count; i++) exit[i] = exit[i] === 1 ? 1 : 0;
  return { cornerAt, zone, exit, straightAt, inside };
};

/**
 * Leaving room (v3 section 5): a target never moves toward a car alongside past ROOM_M, and holds where it is when
 * already closer. A car straight ahead or behind is not alongside, or a follower could never pull out of its wake.
 */
export const createRoomKeeper = (track: ITrack, traffic: ITraffic, self: number) => {
  const { length } = track;
  const half = length / 2;
  const car = traffic.cars[self];
  return (room: IRoom) => {
    room.held = false;
    const own = car.d - room.lineD;
    for (let id = 0; id < traffic.cars.length; id++) {
      if (id === self || traffic.active[id] === 0) continue;
      let g = traffic.cars[id].s - car.s;
      if (g > half) g -= length;
      else if (g < -half) g += length;
      const other = traffic.offset[id];
      const dd = other - own;
      const across = Math.abs(dd);
      const along = Math.abs(g);
      if (along >= ALONGSIDE_S || across >= ALONGSIDE_D || (across < CAR_WIDTH && along >= CAR_LENGTH)) continue;
      const n = dd > 0 ? 1 : -1;
      const limit = Math.max(own * n, other * n - ROOM_M);
      if ((room.target - room.lineD) * n > limit) {
        room.target = room.lineD + limit * n;
        room.held = true;
      }
    }
  };
};

export const createRivalDriver = (
  track: ITrack,
  line: ILine,
  tables: IRivalTables,
  vehicle: IVehicle,
  traffic: ITraffic,
  clock: Readonly<IClock>,
  self: number,
): IRivalDriver => {
  const { car, motion } = vehicle;
  const { wallLeft, wallRight, count } = track.tables;
  const { length } = track;
  const half = length / 2;
  const pedals: IPedals = { throttle: 0, brake: 0, drive: 1, target: 0, targetRate: 0, targetAccel: 0, boost: false, offLine: false };
  const lp: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  const ask: IAssistQuery = { s: 0, speed: 0, factor: 1, assist: 0 };
  const room: IRoom = { target: 0, lineD: 0, held: false };
  const keepRoom = createRoomKeeper(track, traffic, self);
  const variation = new Float32Array(track.corners.length);
  // per step numbers on one object, so nothing a step does boxes a double
  const plan = {
    mode: LINE,
    offset: 0, // target minus the line
    passing: -1, // car id being passed
    passSide: 0,
    giveSide: 0, // the side a GIVE moves to, kept until the player is by
    passD: 0, // the d a pass aims for, beside the passed car's lane
    defended: -1, // straight index already defended
    blocked: false, // held behind a slower car on the last step
    reactionS: 0,
    reachLeft: 0,
    reachRight: 0,
    gap: 0, // scratch: the last gap() result
    aheadGap: 0,
    space: 0, // scratch: the last passRoom() result
  };

  /** Signed distance along s from this car to car id, into plan.gap. */
  const gap = (id: number) => {
    let g = traffic.cars[id].s - car.s;
    if (g > half) g -= length;
    else if (g < -half) g += length;
    plan.gap = g;
  };

  /** Nearest car ahead in the lane of the car or of its target, into plan.aheadGap; its id, or -1. lp is where the car is. */
  const nearestAhead = () => {
    const own = car.d - lp.d;
    const aim = pedals.target - lp.d;
    let found = -1;
    plan.aheadGap = Infinity;
    for (let id = 0; id < traffic.cars.length; id++) {
      if (id === self || traffic.active[id] === 0) continue;
      gap(id);
      if (plan.gap <= 0 || plan.gap >= plan.aheadGap) continue;
      // in the lane, or moving into it
      const lane = traffic.offset[id];
      const going = traffic.aim[id];
      if (Math.min(Math.abs(lane - own), Math.abs(lane - aim), Math.abs(going - own), Math.abs(going - aim)) < LANE_M) {
        found = id;
        plan.aheadGap = plan.gap;
      }
    }
    return found;
  };

  /** True when a car in the lane of plan.passD, LANE_LOOK_M ahead or alongside, would stop a pass there. */
  const laneTaken = (passed: number) => {
    const lane = plan.passD - lp.d;
    for (let id = 0; id < traffic.cars.length; id++) {
      if (id === self || id === passed || traffic.active[id] === 0) continue;
      gap(id);
      if (plan.gap <= -ALONGSIDE_S * 2 || plan.gap >= LANE_LOOK_M) continue;
      if (Math.abs(traffic.offset[id] - lane) >= ROOM_M) continue;
      // Autodrive passes a train one car at a time: only a car beside the gap it aims for stops it
      if (plan.gap < ALONGSIDE_S * 2 || (!driver.eager && traffic.cars[id].speed < car.speed)) return true;
    }
    return false;
  };

  /** Pulls out to the side of car id with more room, else the other side, when that side is clear. */
  const tryPass = (id: number) => {
    const other = lp.d + traffic.offset[id]; // the passed car's lane, where this car is
    const roomLeft = plan.reachLeft - other;
    const roomRight = plan.reachRight + other;
    const first = roomLeft >= roomRight ? 1 : -1;
    for (let k = 0; k < 2; k++) {
      const side = k === 0 ? first : -first;
      const left = side > 0 ? 1 : 0;
      const space = left * roomLeft + (1 - left) * roomRight;
      plan.passD = other + side * Math.min(PASS_OFFSET, space);
      if (space < LANE_M + 0.2 || laneTaken(id)) continue;
      plan.mode = PASS;
      plan.passing = id;
      plan.passSide = side;
      return;
    }
  };

  /** Metres between the passed car's lane and the reach on the side the pass takes, into plan.space. */
  const passRoom = () => {
    const other = lp.d + traffic.offset[plan.passing];
    const left = plan.passSide > 0 ? 1 : 0;
    plan.space = left * (plan.reachLeft - other) + (1 - left) * (plan.reachRight + other);
  };

  /** One defensive move per straight, only with the player sitting in the tow close behind, never in a braking zone. */
  const shouldDefend = (straight: number, cell: number) => {
    if (!driver.defends || plan.defended === straight || tables.zone[cell] === 1) return false;
    if (track.wrap(car.s - track.straights[straight].from) < DEFEND_FROM_M) return false;
    const player = traffic.player;
    if (player === self || traffic.active[player] === 0) return false;
    gap(player);
    if (driver.duel) return plan.gap < 0 && plan.gap > -DUEL_LOOK_M;
    const lane = traffic.offset[player];
    if (Math.abs(traffic.aim[player] - lane) >= SITTING_M || Math.abs(lane - traffic.offset[self]) >= LANE_M) return false;
    return plan.gap < 0 && plan.gap > -DEFEND_LOOK_M;
  };

  /** The steering target this step: the plan, moved at most OFFSET_RATE, and never into a car alongside. */
  const steer = (dt: number) => {
    const cell = Math.min(count - 1, Math.floor(car.s));
    const straight = tables.straightAt[cell];
    lp.s = car.s;
    line.sample(lp);
    plan.reachLeft = wallLeft[cell] - REACH_MARGIN;
    plan.reachRight = wallRight[cell] - REACH_MARGIN;

    if (plan.mode === PASS) {
      gap(plan.passing);
      // not half alongside by the braking point, the pass is off: it tucks in behind for the corner; Autodrive dives on
      const late = !driver.eager && tables.zone[cell] === 1 && tables.exit[cell] === 0 && plan.gap > CAR_LENGTH / 2;
      const offStraight = straight < 0 && !driver.eager;
      if (traffic.active[plan.passing] === 0 || plan.gap < -PASS_CLEAR_M || (offStraight && plan.gap > ALONGSIDE_S) || late) plan.mode = LINE;
      else if (plan.gap > CAR_LENGTH) {
        passRoom();
        if (plan.space < LANE_M) {
          // the car ahead closed the door before the nose got alongside: go the other way, or stay behind
          plan.mode = LINE;
          tryPass(plan.passing);
        }
      }
    } else if (plan.mode === DEFEND && straight < 0) plan.mode = LINE;
    if (driver.giveWay && plan.mode !== GIVE) {
      // away from the player's lane, else toward the wider side of the road
      const lane = traffic.aim[traffic.player] - traffic.offset[self];
      plan.giveSide = Math.abs(lane) > LANE_M / 2 ? -Math.sign(lane) : plan.reachLeft - lp.d >= plan.reachRight + lp.d ? 1 : -1;
      plan.mode = GIVE;
    } else if (!driver.giveWay && plan.mode === GIVE) plan.mode = LINE;
    const open = tables.zone[cell] === 0 || (driver.eager && tables.exit[cell] === 1);
    if (plan.mode === LINE && (straight >= 0 || driver.eager) && open) {
      const ahead = nearestAhead();
      // the tow builds the run: it pulls out late, sooner the faster it closes
      const found = ahead >= 0 ? 1 : 0;
      const run = found * (car.speed - traffic.cars[Math.max(0, ahead)].speed);
      const near = plan.aheadGap < (driver.eager ? EAGER_PULL_M : PASS_PULL_M) + Math.max(0, run) * PASS_PULL_S;
      if (found === 1 && (plan.blocked || run > PASS_SLOWER) && near) tryPass(ahead);
      else if (straight >= 0 && shouldDefend(straight, cell)) {
        plan.mode = DEFEND;
        plan.defended = straight;
      }
    }

    let wanted = 0;
    if (plan.mode === PASS) {
      const other = traffic.offset[plan.passing];
      const left = plan.passSide > 0 ? 1 : 0;
      const passD = left * Math.min(plan.reachLeft, lp.d + other + PASS_OFFSET) + (1 - left) * Math.max(-plan.reachRight, lp.d + other - PASS_OFFSET);
      wanted = passD - lp.d;
    } else if (plan.mode === DEFEND) {
      const inside = tables.inside[plan.defended];
      const edge = inside > 0 ? plan.reachLeft : plan.reachRight;
      wanted = inside * Math.max(0, edge - DEFEND_EDGE) - lp.d;
    } else if (plan.mode === GIVE) wanted = plan.giveSide * GIVE_WAY_M;
    const before = plan.offset;
    const last = pedals.target;
    const most = Math.min(OFFSET_RATE, OFFSET_SLOW.still + OFFSET_SLOW.share * car.speed) * dt;
    plan.offset += Math.min(most, Math.max(-most, wanted - plan.offset));
    const free = lp.d + plan.offset;
    // a target off the line and heading for the reach slows as if braking: stopped dead at the reach, the car would
    // carry its sideways speed into the barrier 0.1 m further on
    const left = free > last ? 1 : 0;
    const outward = (left === 1 && plan.offset > EDGE_OFFSET_M) || (left === 0 && plan.offset < -EDGE_OFFSET_M) ? 1 : 0;
    const space = Math.max(0, left * (plan.reachLeft - last) + (1 - left) * (plan.reachRight + last));
    const edgeMost = Math.sqrt(2 * EDGE_DECEL * space) * dt + (1 - outward) * UNLIMITED_M;
    const eased = Math.min(last + edgeMost, Math.max(last - edgeMost, free));
    room.target = Math.min(plan.reachLeft, Math.max(-plan.reachRight, eased));
    const slowed = eased !== free ? 1 : 0;
    const clamped = room.target !== eased ? 1 : 0;
    room.lineD = lp.d;
    keepRoom(room);
    const held = room.held || clamped === 1 ? 1 : 0;
    // the offset never winds up past the road or a car alongside, so a held target stays where it is
    if (held === 1 || slowed === 1) plan.offset = room.target - lp.d;
    // a held target stands still, a slowed one takes its own motion, one that rides the line the line's, fed forward
    const ride = (1 - held) * (1 - slowed);
    const coast = (1 - held) * slowed;
    pedals.target = room.target;
    pedals.targetRate = ride * (lp.slope * motion.sRate + (plan.offset - before) / dt) + (coast * (room.target - last)) / dt;
    pedals.targetAccel = ride * (lp.bend * motion.sRate * motion.sRate + lp.slope * motion.sAccel);
    pedals.offLine = Math.abs(room.target - car.d) > SWERVE_M;
  };

  /** 1 while the player's car pulls out of this car's lane, beside it or closing from just behind: time to give way. */
  const yielding = () => {
    const player = traffic.player;
    if (player === self || traffic.active[player] === 0) return 0;
    gap(player);
    if (plan.gap >= CAR_LENGTH || plan.gap <= -YIELD_LOOK_M) return 0;
    if (Math.abs(traffic.aim[player]) < YIELD_AIM_M) return 0;
    return Math.abs(traffic.offset[player] - traffic.offset[self]) >= LANE_M ? 1 : 0;
  };

  /** The corner limit at this car's factor, and never closing on a car directly ahead faster than it can stop closing. */
  const speed = () => {
    const cell = Math.min(count - 1, Math.floor(car.s));
    ask.s = car.s;
    ask.speed = car.speed;
    ask.factor = driver.factor * (1 + variation[tables.cornerAt[cell]]) * (1 - YIELD * yielding());
    line.assistSpeed(ask);
    let limit = Math.min(ask.assist, driver.cap);
    plan.blocked = false;
    const ahead = nearestAhead();
    if (ahead >= 0) {
      const leader = traffic.cars[ahead];
      // closing is fine while it could still match speeds FOLLOW_GAP behind, planned gently once either car brakes for
      // a corner, where the car ahead may yet brake harder; inside FOLLOW_GAP it drops back
      const run = tables.zone[cell] === 0 && leader.brake < NO_BRAKE ? 1 : 0;
      const decel = FOLLOW_DECEL_BRAKING + run * (FOLLOW_DECEL - FOLLOW_DECEL_BRAKING);
      // a pass whose target has left the lane keeps the run the tow built
      const pulling = plan.mode === PASS && ahead === plan.passing && Math.abs(pedals.target - lp.d - traffic.offset[ahead]) >= LANE_M ? 1 : 0;
      const room = plan.aheadGap - FOLLOW_GAP + pulling * (FOLLOW_GAP - PULL_OUT_GAP);
      const cap = leader.speed + Math.sqrt(2 * decel * Math.max(0, room)) + FOLLOW_GAIN * Math.min(0, room);
      // held only once the cap reaches its speed: a cap still well above it leaves the car free to accelerate
      plan.blocked = cap < limit && cap < car.speed + BLOCKED_MS;
      limit = Math.min(limit, cap);
    }
    pedals.throttle = 1;
    pedals.brake = 0;
    if (car.speed > limit) {
      pedals.throttle = 0;
      pedals.brake = Math.min(1, (car.speed - limit) / ASSIST_BRAKE_SPAN);
    }
  };

  const driver: IRivalDriver = {
    pedals,
    factor: 1,
    cap: Infinity,
    push: 1,
    giveWay: false,
    defends: true,
    duel: false,
    boost: false,
    eager: false,
    reset(seed, reactionS) {
      const random = seeded(seed);
      for (let c = 0; c < variation.length; c++) variation[c] = VARIATION * (2 * random() - 1);
      lp.s = car.s;
      line.sample(lp);
      plan.reactionS = reactionS;
      plan.mode = LINE;
      plan.offset = car.d - lp.d;
      pedals.target = car.d;
      plan.passing = -1;
      plan.defended = -1;
      plan.blocked = false;
      driver.cap = Infinity;
      driver.push = 1;
      driver.giveWay = false;
      driver.boost = false;
    },
    drive(dt) {
      pedals.drive = driver.push;
      pedals.boost = false;
      if (clock.raceS < plan.reactionS) {
        // still on the grid: the reaction to lights out has not come yet
        pedals.throttle = 0;
        pedals.brake = 0;
        pedals.target = car.d;
        pedals.targetRate = 0;
        pedals.targetAccel = 0;
        pedals.offLine = false;
        return pedals;
      }
      steer(dt);
      speed();
      // the only rival with overtake mode: armed at a detection line, it spends its battery to the next braking zone
      pedals.boost = driver.duel && car.overtakeMode && plan.mode !== GIVE;
      // the battery goes on the pass itself once nothing holds the car back, where the extra speed counts
      driver.boost = plan.mode === PASS && !plan.blocked && tables.straightAt[Math.min(count - 1, Math.floor(car.s))] >= 0;
      return pedals;
    },
  };
  return driver;
};
