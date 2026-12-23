// What happens in a running race, one fixed step at a time after the field has moved: the player's place, completed
// passes and lost places, tokens, near misses, the slipstream bonus, boost, contacts and crashes, and the Sphere going
// by. It feels good, not competitive (owner item 38): points come often and nothing costs any.
// Numbers a step needs live on objects and typed arrays, so nothing is boxed.
import type { IGameState, ITrack } from '../contracts';
import { CAR_WIDTH } from '../sim/contact';
import { PLAYER, type IField } from '../sim/field';
import type { IEvents } from './events';
import { medalFor } from './medal';
import { emitMoment } from './moments';
import { note, NOTE, type INotes } from './notes';
import type { IRewindPart } from './rewind';
import { createScore, type IChain } from './score';
import type { ITokens } from './tokens';

export type TGameStateWritable = { -readonly [K in keyof IGameState]: IGameState[K] };

const PASS_M = 6;
const PASS_HOLD_S = 0.75;
const ENGAGE_M = 10; // a rival this far ahead is not being passed yet: a touch before then does not spoil the pass
const CONTACT_GAP_S = 1; // a long touch with one rival is one contact
const NEAR_ALONG_M = 4; // centres this close along the road: the cars overlap
const NEAR_SIDE_M = 1; // and their sides this close: a hand's width at racing speed
const NEAR_APART_M = 15; // a meeting ends once the cars are this far apart
const NEAR_SPEED = 100 / 3.6;
const NEAR_CLEAN_S = 1; // no contact with that car this long before
const TOW_ON = 0.3;
const TOW_OFF = 0.1;
const SLIPSTREAM_S = 1.5;
const BOOST_BONUS = { token: 0.05, clean: 0.2, slipstream: 0.2 } as const;
const CRASH_WALL = 6; // m/s into a barrier from above 100 km/h
const CRASH_CAR = 9; // m/s of closing speed with a rival: once in a race or two, any softer is racing
const CRASH_SPEED = 100 / 3.6;
const CRASH_GAP_S = 4;
export const POINTS = { overtake: 100, clean: 50, lead: 200, nearMiss: 30, slipstream: 40, collectFinish: 300 } as const;
const FINISH_POINTS: readonly number[] = [500, 400, 300, 250, 200, 150, 100, 80, 60, 40, 20, 10];

/** What the finish reads: filled during the race. */
export interface IRaceLog {
  topSpeed: number;
  ring: number; // what the last ring taken was worth
}

export interface IRules extends IRewindPart {
  readonly log: IRaceLog;
  readonly chain: IChain;
  /** A new race from the grid or a seek: everything per race back to the start. */
  reset(): void;
  /** One running step after the field moved and the clock advanced; true once the player's car finished. */
  step(dt: number): boolean;
  /** The finish points, once the line is crossed; returns them. */
  bank(): number;
}

export interface IRulesDeps {
  readonly track: ITrack;
  readonly field: IField;
  readonly tokens: ITokens;
  readonly state: TGameStateWritable;
  readonly events: IEvents;
  readonly notes: INotes;
  readonly crash: (other: number) => void; // a hard hit: slow motion and the cinematic camera; other is -1 for a wall
}

export const createRules = ({ track, field, tokens, state, events, notes, crash }: IRulesDeps): IRules => {
  const { of } = events;
  const rivals = field.cars.length - 1;
  const car = field.cars[PLAYER];
  const vehicle = field.vehicles[PLAYER];
  const half = track.length / 2;
  const sphereS = track.landmarks.find((landmark) => landmark.id === 'sphere')?.s ?? NaN;
  const score = createScore(state, notes);
  const log: IRaceLog = { topSpeed: 0, ring: 0 };
  const ahead = new Uint8Array(rivals); // the player has passed the rival and holds the place
  const scored = new Uint8Array(rivals); // the pass on the rival scored already: a retake scores nothing
  const hold = new Float64Array(rivals); // seconds the 6 m lead, or deficit once passed, has held
  const engagedS = new Float64Array(rivals); // the last time the rival was clearly ahead
  const contactS = new Float64Array(rivals);
  const apart = new Uint8Array(rivals); // a near miss is ready: the cars were apart since the last one
  const t = { towS: 0, towPaid: 0, boosting: false, towing: false, led: 0, sphere: 0, crashS: -Infinity };

  const hit = (other: number) => {
    if (field.clock.raceS - t.crashS < CRASH_GAP_S) return;
    t.crashS = field.clock.raceS;
    crash(other);
  };

  const complete = (r: number) => {
    ahead[r] = 1;
    hold[r] = 0;
    field.cars[r + 1].passed = true;
    const position = state.position;
    of.overtake.rival = r;
    of.overtake.position = position;
    if (scored[r] === 1) {
      of.overtake.points = 0;
      events.emit('overtake');
      note(notes, NOTE.retake, r, position);
      return;
    }
    scored[r] = 1;
    const clean = contactS[r] < engagedS[r];
    if (clean) car.energy01 = Math.min(1, car.energy01 + BOOST_BONUS.clean);
    let points = score.add('overtake', POINTS.overtake + (clean ? POINTS.clean : 0), car.s, r + 1);
    const lead = position === 1 && t.led === 0;
    if (lead) {
      t.led = 1;
      points += score.add('lead', POINTS.lead, car.s, r + 1);
    }
    state.overtakes++;
    of.overtake.points = points;
    events.emit('overtake');
    note(notes, lead ? NOTE.lead : NOTE.overtake, r, points);
  };

  const lose = (r: number) => {
    ahead[r] = 0;
    hold[r] = 0;
    engagedS[r] = field.clock.raceS;
    of.lost.rival = r;
    of.lost.position = state.position;
    events.emit('lost');
    note(notes, NOTE.lost, r, state.position);
  };

  /** A pass is complete 6 m ahead held for 0.75 s; a rival doing the same takes the place back. Near misses on the way. */
  const rivalsStep = (dt: number) => {
    const mine = field.progress[PLAYER];
    for (let r = 0; r < rivals; r++) {
      const id = r + 1;
      if (field.traffic.active[id] === 0) continue;
      const rel = mine - field.progress[id];
      if (ahead[r] === 0) {
        if (rel < -ENGAGE_M) engagedS[r] = field.clock.raceS;
        if (rel >= PASS_M) {
          hold[r] += dt;
          if (hold[r] >= PASS_HOLD_S) complete(r);
        } else hold[r] = 0;
      } else if (rel <= -PASS_M) {
        hold[r] += dt;
        if (hold[r] >= PASS_HOLD_S) lose(r);
      } else hold[r] = 0;

      const other = field.cars[id];
      let along = other.s - car.s;
      if (along > half) along -= track.length;
      else if (along < -half) along += track.length;
      if (along > NEAR_APART_M || along < -NEAR_APART_M) apart[r] = 1;
      else if (
        apart[r] === 1 &&
        Math.abs(along) < NEAR_ALONG_M &&
        Math.abs(other.d - car.d) - CAR_WIDTH < NEAR_SIDE_M &&
        car.speed > NEAR_SPEED &&
        field.clock.raceS - contactS[r] > NEAR_CLEAN_S
      ) {
        apart[r] = 0;
        note(notes, NOTE.nearMiss, r, score.add('nearMiss', POINTS.nearMiss, car.s, id));
      }
    }
  };

  /** Car to car contact with the player: an event a second per rival, a crash when it was hard; never any points lost. */
  const bumps = () => {
    const { contacts } = field;
    for (let k = 0; k < contacts.count; k++) {
      const a = contacts.a[k];
      const b = contacts.b[k];
      if (a !== PLAYER && b !== PLAYER) continue;
      const other = a === PLAYER ? b : a;
      const r = other - 1;
      const since = field.clock.raceS - contactS[r];
      contactS[r] = field.clock.raceS;
      if (contacts.impact[k] > CRASH_CAR) hit(other);
      if (since < CONTACT_GAP_S) continue;
      if (contacts.fault[k] === PLAYER) state.contacts++;
      of.bump.rival = r;
      of.bump.impact = contacts.impact[k];
      events.emit('bump');
    }
  };

  const barriers = () => {
    const ev = vehicle.events;
    if (ev.impact > 0) {
      of.contact.impact = ev.impact;
      events.emit('contact');
      if (ev.impact > CRASH_WALL && vehicle.prev.speed > CRASH_SPEED) hit(-1);
    }
    if (ev.scrape) events.emit('scrape');
    if (ev.kerb) events.emit('kerb');
    if (ev.shift) {
      of.shift.gear = car.gear;
      events.emit('shift');
    }
  };

  /** Boost, the tow and the slipstream bonus: 1.5 s close behind a car pays once per tow. */
  const energy = (dt: number) => {
    if (car.boosting !== t.boosting) {
      t.boosting = car.boosting;
      of.boost.on = car.boosting;
      events.emit('boost');
      if (car.boosting) emitMoment('boost', car.s);
    }
    const towing = car.tow01 > TOW_ON;
    if (towing !== t.towing) {
      t.towing = towing;
      of.tow.on = towing;
      events.emit('tow');
    }
    if (towing) t.towS += dt;
    else if (car.tow01 < TOW_OFF) {
      t.towS = 0;
      t.towPaid = 0;
    }
    if (t.towPaid === 1 || t.towS < SLIPSTREAM_S) return;
    t.towPaid = 1;
    car.energy01 = Math.min(1, car.energy01 + BOOST_BONUS.slipstream);
    const leader = state.position > 1 ? field.state.order[state.position - 2] : -1;
    note(notes, NOTE.slipstream, 0, score.add('slipstream', POINTS.slipstream, car.s, leader));
  };

  const collect = () => {
    for (let i = tokens.reach(car, field.clock); i >= 0; i = tokens.reach(car, field.clock)) {
      state.collected++;
      car.energy01 = Math.min(1, car.energy01 + BOOST_BONUS.token);
      const { s, value } = tokens.tokens[i];
      log.ring = value;
      note(notes, NOTE.collect, i, score.add('collect', value, s, -1));
    }
  };

  const record = () => {
    if (car.speed > log.topSpeed) log.topSpeed = car.speed;
    if (t.sphere === 0 && field.progress[PLAYER] >= sphereS) {
      t.sphere = 1;
      emitMoment('sphere', sphereS);
    }
  };

  // the snapshot a rewind returns to: the score, the counts and each rival's pass flags
  const GAME_SLOTS = 10;
  return {
    log,
    chain: score.chain,
    size: GAME_SLOTS + 2 * rivals,
    save(out, at) {
      out[at] = state.points;
      out[at + 1] = state.combo;
      out[at + 2] = state.bestCombo;
      out[at + 3] = score.chain.heat;
      out[at + 4] = score.chain.left;
      out[at + 5] = state.overtakes;
      out[at + 6] = state.collected;
      out[at + 7] = state.contacts;
      out[at + 8] = t.led;
      out[at + 9] = t.sphere;
      for (let r = 0; r < rivals; r++) {
        out[at + GAME_SLOTS + r] = ahead[r];
        out[at + GAME_SLOTS + rivals + r] = scored[r];
      }
    },
    load(from, at) {
      state.points = from[at];
      state.combo = from[at + 1];
      state.bestCombo = from[at + 2];
      score.chain.heat = from[at + 3];
      score.chain.left = from[at + 4];
      state.overtakes = from[at + 5];
      state.collected = from[at + 6];
      state.contacts = from[at + 7];
      t.led = from[at + 8];
      t.sphere = from[at + 9];
      for (let r = 0; r < rivals; r++) {
        ahead[r] = from[at + GAME_SLOTS + r];
        scored[r] = from[at + GAME_SLOTS + rivals + r];
      }
      hold.fill(0);
      engagedS.fill(field.clock.raceS);
      contactS.fill(-Infinity);
      apart.fill(0);
      t.towS = 0;
      t.towPaid = 0;
      t.boosting = false;
      t.towing = false;
      state.position = car.place;
      tokens.rewind(car, field.clock);
    },
    reset() {
      score.reset();
      log.topSpeed = 0;
      ahead.fill(0);
      scored.fill(0);
      hold.fill(0);
      engagedS.fill(0);
      contactS.fill(-Infinity);
      apart.fill(1);
      t.towS = 0;
      t.towPaid = 0;
      t.boosting = false;
      t.towing = false;
      t.led = 0;
      t.sphere = 0;
      t.crashS = -Infinity;
      state.overtakes = 0;
      state.collected = 0;
      state.contacts = 0;
      state.position = car.place;
      tokens.restart(car);
    },
    step(dt) {
      state.position = car.place;
      barriers();
      bumps();
      rivalsStep(dt);
      energy(dt);
      collect();
      score.step(dt);
      record();
      return !Number.isNaN(field.finishS[PLAYER]);
    },
    bank() {
      // alone the lap itself pays the collect bank; in a field the place pays, and gold's share of the tokens adds it
      const place = rivals === 0 ? 0 : FINISH_POINTS[Math.min(FINISH_POINTS.length, state.position) - 1];
      const gold = medalFor(state.collected, tokens.tokens.length * tokens.laps) === 'gold';
      const points = place + (rivals === 0 || gold ? POINTS.collectFinish : 0);
      score.bank(points);
      return points;
    },
  };
};
