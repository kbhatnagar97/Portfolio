// Car to car contact (v3 section 5). Every car is a box, 5.3 m by 1.8 m, a little inside the real 5.5 by 1.9 so
// touches read as touches, turned in (s, d) to the pair's mean heading: two cars on a line that crosses the road sit
// nose to tail, not corner to corner. After every car has moved, each overlapping pair is resolved once: a nose to
// tail hit trades speed along the heading, a side contact pushes apart across it, and a heavy hit spins a car. Numbers
// cross calls in objects and typed arrays only, as in sim/vehicle.ts.
import type { IVehicle } from './vehicle';

export const CAR_LENGTH = 5.3;
export const CAR_WIDTH = 1.8;
const BEHIND_SHARE = 0.6; // lateral overlap above this share of the width is a nose to tail hit
const RESTITUTION_LONG = 0.3;
const RESTITUTION_SIDE = 0.4;
const SIDE_LOSS = 0.02; // speed share both cars lose in a side contact
const SIDE_SPEED_SHARE = 0.2; // of the speed difference, added to a side impact
export const RUB_MS = 1.5; // below this closing speed a touch is a rub: no event, no fault
const MOVED_M = 0.3; // a steering target that shifted this far toward the other car in 0.5 s moved over
const SPIN_ONE = 6; // m/s: spins the car not at fault
const SPIN_BOTH = 9; // spins both
const SPIN_FULL = 12; // impact at which spin01 reads 1
const TRAUMA_PER = 0.1; // per m/s of impact
const TRAUMA_CAP = 0.8;
const MAX_CONTACTS = 66; // every pair of twelve cars
const REACH = CAR_LENGTH + CAR_WIDTH; // no turned box reaches further along s or d
const HEADING_SIN_CAP = 0.7;

/** This step's contacts at or above RUB_MS, by car id. */
export interface IContacts {
  count: number;
  readonly a: Uint8Array;
  readonly b: Uint8Array;
  readonly impact: Float32Array; // closing speed, m/s
  readonly fault: Int8Array; // car id at fault, -1 when nobody moved over
  readonly spun: Uint8Array; // bit 1: a spun, bit 2: b spun
}

export interface IContactSolver {
  readonly contacts: IContacts;
  /** Every overlapping pair of cars whose active flag is 1; moved holds each car's steering target shift over 0.5 s. */
  resolve(active: Uint8Array, moved: Float32Array): void;
}

export const createContactSolver = (length: number, vehicles: readonly IVehicle[]): IContactSolver => {
  const half = length / 2;
  const contacts: IContacts = {
    count: 0,
    a: new Uint8Array(MAX_CONTACTS),
    b: new Uint8Array(MAX_CONTACTS),
    impact: new Float32Array(MAX_CONTACTS),
    fault: new Int8Array(MAX_CONTACTS),
    spun: new Uint8Array(MAX_CONTACTS),
  };
  // along and across: b from a in the pair's heading frame; sin and cos: that heading against s
  const pair = { along: 0, across: 0, sin: 0, cos: 1, impact: 0 };

  /** Speed loss and frozen steering for a car hit hard enough; pair.impact holds the closing speed. */
  const spin = (id: number) => {
    const vehicle = vehicles[id];
    vehicle.car.spin01 = Math.max(vehicle.car.spin01, Math.min(1, pair.impact / SPIN_FULL));
    vehicle.spin();
  };

  /** Impact, side and trauma on one car; pair.impact holds the closing speed. */
  const mark = (id: number, side: number) => {
    const car = vehicles[id].car;
    if (pair.impact > car.impact) {
      car.impact = pair.impact;
      car.impactSide = side;
    }
    car.trauma = Math.min(1, car.trauma + Math.min(TRAUMA_CAP, TRAUMA_PER * pair.impact));
  };

  /** One overlapping pair, b at pair.along and pair.across from a in the heading frame. */
  const resolvePair = (i: number, j: number, moved: Float32Array) => {
    const a = vehicles[i].car;
    const b = vehicles[j].car;
    const { sin, cos } = pair;
    const along = pair.along;
    const across = pair.across;
    let fault = -1;
    let n = 0; // the side b lies on from a, 1 left; 0 for nose to tail
    pair.impact = 0;
    if (CAR_WIDTH - Math.abs(across) > BEHIND_SHARE * CAR_WIDTH) {
      // nose to tail, pushed apart along the heading: the car behind is at fault
      const back = along > 0 ? i : j;
      const front = along > 0 ? j : i;
      const behind = vehicles[back].car;
      const ahead = vehicles[front].car;
      const push = (CAR_LENGTH - Math.abs(along)) / 2;
      behind.s -= push * cos;
      behind.distance -= push * cos;
      behind.d -= push * sin;
      ahead.s += push * cos;
      ahead.distance += push * cos;
      ahead.d += push * sin;
      const closing = behind.speed - ahead.speed;
      if (closing > 0) {
        const share = ((1 + RESTITUTION_LONG) / 2) * closing;
        behind.speed -= share;
        ahead.speed += share;
        pair.impact = closing;
        fault = back;
      }
    } else {
      // side by side: apart across the heading, the sideways speeds traded, and the car that moved over is at fault
      n = across > 0 ? 1 : -1;
      const push = (CAR_WIDTH - Math.abs(across)) / 2;
      a.s += n * push * sin;
      a.distance += n * push * sin;
      a.d -= n * push * cos;
      b.s -= n * push * sin;
      b.distance -= n * push * sin;
      b.d += n * push * cos;
      // each car's speed across the heading frame; two cars on one heading close at nothing whatever their speeds
      const sideA = a.vd * cos - Math.sqrt(Math.max(0, a.speed * a.speed - a.vd * a.vd)) * sin;
      const sideB = b.vd * cos - Math.sqrt(Math.max(0, b.speed * b.speed - b.vd * b.vd)) * sin;
      const closing = (sideA - sideB) * n;
      if (closing > 0) {
        const share = ((1 + RESTITUTION_SIDE) / 2) * closing;
        a.vd -= (n * share) / cos;
        b.vd += (n * share) / cos;
        pair.impact = closing + SIDE_SPEED_SHARE * Math.abs(a.speed - b.speed);
        const towardB = moved[i] * n;
        const towardA = -moved[j] * n;
        if (towardA > MOVED_M || towardB > MOVED_M) fault = towardB >= towardA ? i : j;
      }
    }
    vehicles[i].settle();
    vehicles[j].settle();
    if (pair.impact < RUB_MS || contacts.count >= MAX_CONTACTS) return;
    if (n !== 0) {
      a.speed *= 1 - SIDE_LOSS;
      b.speed *= 1 - SIDE_LOSS;
    }
    mark(i, n);
    mark(j, -n);
    let spun = 0;
    if (pair.impact > SPIN_BOTH || (pair.impact > SPIN_ONE && fault === j)) spun |= 1;
    if (pair.impact > SPIN_BOTH || (pair.impact > SPIN_ONE && fault === i)) spun |= 2;
    if ((spun & 1) !== 0) spin(i);
    if ((spun & 2) !== 0) spin(j);
    const k = contacts.count++;
    contacts.a[k] = i;
    contacts.b[k] = j;
    contacts.impact[k] = pair.impact;
    contacts.fault[k] = fault;
    contacts.spun[k] = spun;
  };

  return {
    contacts,
    resolve(active, moved) {
      contacts.count = 0;
      const n = vehicles.length;
      for (let i = 0; i < n; i++) {
        if (active[i] === 0) continue;
        for (let j = i + 1; j < n; j++) {
          if (active[j] === 0) continue;
          const a = vehicles[i].car;
          const b = vehicles[j].car;
          let ds = b.s - a.s;
          if (ds > half) ds -= length;
          else if (ds < -half) ds += length;
          if (ds >= REACH || ds <= -REACH) continue;
          const dd = b.d - a.d;
          if (dd >= REACH || dd <= -REACH) continue;
          const sin = Math.min(HEADING_SIN_CAP, Math.max(-HEADING_SIN_CAP, (a.vd / Math.max(1, a.speed) + b.vd / Math.max(1, b.speed)) / 2));
          const cos = Math.sqrt(1 - sin * sin);
          const along = ds * cos + dd * sin;
          const across = dd * cos - ds * sin;
          if (along >= CAR_LENGTH || along <= -CAR_LENGTH || across >= CAR_WIDTH || across <= -CAR_WIDTH) continue;
          pair.along = along;
          pair.across = across;
          pair.sin = sin;
          pair.cos = cos;
          resolvePair(i, j, moved);
        }
      }
    },
  };
};
