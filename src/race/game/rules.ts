// What happens in a running race (v3 section 6), one fixed step at a time after the field has moved: the player's place,
// completed passes and lost places, points, contacts with cars and barriers, boost, tow, sector splits and the line,
// plus the log the debrief is built from. Numbers a step needs live on objects and typed arrays, so nothing is boxed.
import type { IGameState, IReferenceRace, TSectorIndex, TSectorState } from '../contracts';
import { PLAYER, type IField } from '../sim/field';
import type { IEvents } from './events';
import { note, NOTE, type INotes } from './notes';

export type TGameStateWritable = { -readonly [K in keyof IGameState]: IGameState[K] };

const PASS_M = 6;
const PASS_HOLD_S = 0.75;
const ENGAGE_M = 10; // a rival this far ahead is not being passed yet: a touch before then does not spoil the pass
const TOW_ON = 0.3;
const TOW_BEFORE_S = 2;
const CONTACT_COOLDOWN_S = 1; // a long touch with one rival is one contact
const WALL_HIT = 3; // m/s into a barrier that costs points
const TOW_NOTE_GAP_S = 6;
const LOG_MAX = 32;
const MARK_MAX = 64;
const TRACE_MAX = 1200; // 20 minutes of whole seconds
const UINT16_MAX = 65535;
export const POSITION_EVERY_M = 100;
export const POINTS = { overtake: 100, clean: 50, late: 50, tow: 25, lead: 100, cleanRace: 200, purple: 50, contact: -50, spin: -150, wall: -25 } as const;
export const FINISH_POINTS: readonly number[] = [500, 360, 300, 240, 200, 160, 120, 80, 40, 20, 0, 0];
export const MARK = { overtake: 0, lost: 1, bump: 2 } as const;
export const LINE = { finish: 0, overtakes: 1, clean: 2, late: 3, tow: 4, lead: 5, cleanRace: 6, purple: 7, contacts: 8, spins: 9, walls: 10 } as const;
const LINES = 11;

/** What the debrief is built from: filled during the race, read once at the finish. */
export interface IRaceLog {
  passes: number; // scored passes, in order
  readonly passRival: Int8Array;
  readonly passMs: Float64Array; // race time of the move
  readonly passS: Float32Array; // where the move was made
  readonly passClean: Uint8Array;
  readonly passLate: Uint8Array;
  readonly passTow: Uint8Array;
  readonly passPoints: Int16Array;
  marks: number;
  readonly markKind: Uint8Array;
  readonly markS: Float32Array;
  readonly markD: Float32Array;
  positions: number; // the player's place every 100 m of race distance
  readonly position: Uint8Array;
  traces: number; // race distance in metres at every whole second
  readonly trace: Uint16Array;
  readonly lines: Int32Array; // points applied per LINE, after the floor at 0
  readonly counts: Int32Array; // how many times each LINE scored
  topSpeed: number;
  towS: number;
  boostS: number;
  lead: boolean;
  dirty: boolean; // a contact at fault or a barrier hit: no clean race bonus
}

export interface IRules {
  readonly log: IRaceLog;
  readonly sectorStates: TSectorState[]; // 3, 'none' until crossed
  readonly ahead: Uint8Array; // per rival: the player has passed it and holds the place
  readonly closest: Float32Array; // per rival: the smallest gap while behind it, m
  readonly closestS: Float32Array; // per rival: where that was
  readonly fresh: Uint8Array; // per rival: its chapter is new to this visitor; the game sets it from the save
  /** A new race from the grid or a seek: everything per race back to the start. */
  reset(): void;
  /** One running step after the field moved and the clock advanced; true once the player's car finished. */
  step(dt: number): boolean;
  /** Finish points and the clean race bonus, once the line is crossed. */
  bank(): void;
}

export interface IRulesDeps {
  readonly field: IField;
  readonly state: TGameStateWritable;
  readonly events: IEvents;
  readonly notes: INotes;
  readonly reference: Readonly<IReferenceRace>;
  readonly sectorMarks: readonly [number, number, number]; // race distance at the end of each sector
  readonly sessionBest: Float64Array; // best split per sector this visit, NaN for none
}

export const createRules = ({ field, state, events, notes, reference, sectorMarks, sessionBest }: IRulesDeps): IRules => {
  const { of } = events;
  const rivals = field.cars.length - 1;
  const car = field.cars[PLAYER];
  const vehicle = field.vehicles[PLAYER];
  const { zone } = field.tables;
  const cells = zone.length;
  const log: IRaceLog = {
    passes: 0,
    passRival: new Int8Array(LOG_MAX),
    passMs: new Float64Array(LOG_MAX),
    passS: new Float32Array(LOG_MAX),
    passClean: new Uint8Array(LOG_MAX),
    passLate: new Uint8Array(LOG_MAX),
    passTow: new Uint8Array(LOG_MAX),
    passPoints: new Int16Array(LOG_MAX),
    marks: 0,
    markKind: new Uint8Array(MARK_MAX),
    markS: new Float32Array(MARK_MAX),
    markD: new Float32Array(MARK_MAX),
    positions: 0,
    position: new Uint8Array(Math.ceil(sectorMarks[2] / POSITION_EVERY_M) + 2),
    traces: 0,
    trace: new Uint16Array(TRACE_MAX),
    lines: new Int32Array(LINES),
    counts: new Int32Array(LINES),
    topSpeed: 0,
    towS: 0,
    boostS: 0,
    lead: false,
    dirty: false,
  };
  const sectorStates: TSectorState[] = ['none', 'none', 'none'];
  const ahead = new Uint8Array(rivals);
  const scored = new Uint8Array(rivals);
  const hold = new Float64Array(rivals); // seconds the 6 m lead, or deficit once passed, has held
  const engagedS = new Float64Array(rivals); // the last time the rival was clearly ahead
  const lastContactS = new Float64Array(rivals);
  const closest = new Float32Array(rivals);
  const closestS = new Float32Array(rivals);
  const fresh = new Uint8Array(rivals);
  // the move that started a pass: where, when, late in a braking zone, out of the tow
  const moveMs = new Float64Array(rivals);
  const moveS = new Float32Array(rivals);
  const moveD = new Float32Array(rivals);
  const moveLate = new Uint8Array(rivals);
  const moveTow = new Uint8Array(rivals);
  const t = {
    towAt: -Infinity, // race time the tow last read above 0.3
    towNoteAt: -Infinity,
    sector: 0,
    sectorFromMs: 0,
    lastProgress: 0,
    nextPositionM: 0,
    nextTraceS: 0,
    boosting: false,
    towing: false,
    armed: false,
  };

  /** Points on a line of the debrief; never below 0 in all. */
  const award = (line: number, points: number) => {
    const before = state.points;
    state.points = Math.max(0, before + points);
    log.lines[line] += state.points - before;
    log.counts[line]++;
  };

  const mark = (kind: number, rival: number) => {
    if (log.marks >= MARK_MAX) return;
    const k = log.marks++;
    log.markKind[k] = kind;
    log.markS[k] = rival >= 0 ? moveS[rival] : car.s;
    log.markD[k] = rival >= 0 ? moveD[rival] : car.d;
  };

  const startMove = (r: number) => {
    moveMs[r] = state.raceMs;
    moveS[r] = car.s;
    moveD[r] = car.d;
    moveLate[r] = zone[Math.min(cells - 1, Math.floor(car.s))];
    moveTow[r] = field.clock.raceS - t.towAt <= TOW_BEFORE_S ? 1 : 0;
  };

  const complete = (r: number) => {
    ahead[r] = 1;
    hold[r] = 0;
    field.cars[r + 1].passed = true;
    const position = state.position;
    of.overtake.rival = r;
    of.overtake.position = position;
    if (scored[r] === 1) {
      // a place retaken: the message, no points
      of.overtake.clean = false;
      of.overtake.late = false;
      of.overtake.tow = false;
      of.overtake.points = 0;
      of.overtake.fresh = false;
      events.emit('overtake');
      note(notes, NOTE.retake, r, position);
      return;
    }
    scored[r] = 1;
    const clean = lastContactS[r] < engagedS[r] ? 1 : 0;
    let points = POINTS.overtake;
    award(LINE.overtakes, POINTS.overtake);
    if (clean === 1) award(LINE.clean, POINTS.clean);
    if (moveLate[r] === 1) award(LINE.late, POINTS.late);
    if (moveTow[r] === 1) award(LINE.tow, POINTS.tow);
    points += clean * POINTS.clean + moveLate[r] * POINTS.late + moveTow[r] * POINTS.tow;
    const lead = position === 1 && !log.lead;
    if (lead) {
      log.lead = true;
      award(LINE.lead, POINTS.lead);
      points += POINTS.lead;
    }
    state.overtakes++;
    state.clean += clean;
    if (log.passes < LOG_MAX) {
      const k = log.passes++;
      log.passRival[k] = r;
      log.passMs[k] = moveMs[r];
      log.passS[k] = moveS[r];
      log.passClean[k] = clean;
      log.passLate[k] = moveLate[r];
      log.passTow[k] = moveTow[r];
      log.passPoints[k] = points;
    }
    mark(MARK.overtake, r);
    of.overtake.clean = clean === 1;
    of.overtake.late = moveLate[r] === 1;
    of.overtake.tow = moveTow[r] === 1;
    of.overtake.points = points;
    of.overtake.fresh = fresh[r] === 1;
    events.emit('overtake');
    note(notes, lead ? NOTE.lead : NOTE.overtake, r, points * 16 + position);
  };

  const lose = (r: number) => {
    ahead[r] = 0;
    hold[r] = 0;
    engagedS[r] = field.clock.raceS;
    const position = state.position;
    mark(MARK.lost, -1);
    of.lost.rival = r;
    of.lost.position = position;
    events.emit('lost');
    note(notes, NOTE.lost, r, position);
  };

  /** gdd v3 6: a pass is complete 6 m ahead held for 0.75 s; a rival doing the same takes the place back. */
  const passes = (dt: number) => {
    const mine = field.progress[PLAYER];
    for (let r = 0; r < rivals; r++) {
      const id = r + 1;
      if (field.traffic.active[id] === 0) continue;
      const rel = mine - field.progress[id];
      if (ahead[r] === 0) {
        if (rel < -ENGAGE_M) engagedS[r] = field.clock.raceS;
        if (rel < 0 && -rel < closest[r]) {
          closest[r] = -rel;
          closestS[r] = car.s;
        }
        if (rel >= PASS_M) {
          if (hold[r] === 0) startMove(r);
          hold[r] += dt;
          if (hold[r] >= PASS_HOLD_S) complete(r);
        } else hold[r] = 0;
      } else if (rel <= -PASS_M) {
        hold[r] += dt;
        if (hold[r] >= PASS_HOLD_S) lose(r);
      } else hold[r] = 0;
    }
  };

  /** Car to car contact with the player: one per rival a second, points only at fault. */
  const bumps = () => {
    const { contacts } = field;
    for (let k = 0; k < contacts.count; k++) {
      const a = contacts.a[k];
      const b = contacts.b[k];
      if (a !== PLAYER && b !== PLAYER) continue;
      const other = a === PLAYER ? b : a;
      const r = other - 1;
      const since = field.clock.raceS - lastContactS[r];
      lastContactS[r] = field.clock.raceS;
      if (since < CONTACT_COOLDOWN_S) continue;
      const fault = contacts.fault[k] === PLAYER;
      of.bump.rival = r;
      of.bump.impact = contacts.impact[k];
      of.bump.fault = fault;
      events.emit('bump');
      mark(MARK.bump, -1);
      if (!fault) continue;
      state.contacts++;
      log.dirty = true;
      const spun = (contacts.spun[k] & (other === a ? 1 : 2)) !== 0;
      award(spun ? LINE.spins : LINE.contacts, spun ? POINTS.spin : POINTS.contact);
      note(notes, spun ? NOTE.spin : NOTE.contact, r, spun ? POINTS.spin : POINTS.contact);
    }
  };

  const barriers = () => {
    const ev = vehicle.events;
    if (ev.impact > 0) {
      of.contact.impact = ev.impact;
      events.emit('contact');
      if (ev.impact > WALL_HIT) {
        award(LINE.walls, POINTS.wall);
        log.dirty = true;
        note(notes, NOTE.wall, 0, POINTS.wall);
      }
    }
    if (ev.scrape) events.emit('scrape');
    if (ev.kerb) events.emit('kerb');
    if (ev.shift) {
      of.shift.gear = car.gear;
      events.emit('shift');
    }
  };

  const energy = (dt: number) => {
    if (car.boosting !== t.boosting) {
      t.boosting = car.boosting;
      of.boost.on = car.boosting;
      of.boost.overtake = car.overtakeMode;
      events.emit('boost');
    }
    if (car.boosting) log.boostS += dt;
    if (car.overtakeMode && !t.armed) note(notes, NOTE.ready, 0, 0);
    t.armed = car.overtakeMode;
    const towing = car.tow01 > TOW_ON;
    if (towing) {
      t.towAt = field.clock.raceS;
      log.towS += dt;
    }
    if (towing === t.towing) return;
    t.towing = towing;
    of.tow.on = towing;
    events.emit('tow');
    if (towing && field.clock.raceS - t.towNoteAt > TOW_NOTE_GAP_S) {
      t.towNoteAt = field.clock.raceS;
      note(notes, NOTE.tow, 0, 0);
    }
  };

  /** Splits at the end of each sector, timed inside the step: purple beats the reference race, green this visit's best. */
  const sectors = (dt: number) => {
    const mine = field.progress[PLAYER];
    while (t.sector < 3 && mine >= sectorMarks[t.sector]) {
      const i = t.sector;
      const crossMs = (field.clock.raceS - (dt * (mine - sectorMarks[i])) / Math.max(1e-6, mine - t.lastProgress)) * 1000;
      const split = crossMs - t.sectorFromMs;
      t.sectorFromMs = crossMs;
      state.sectorMs[i] = split;
      const sectorState: TSectorState = split < reference.sectorsMs[i] ? 'purple' : split < sessionBest[i] || Number.isNaN(sessionBest[i]) ? 'green' : 'yellow';
      if (!(sessionBest[i] <= split)) sessionBest[i] = split;
      sectorStates[i] = sectorState;
      if (sectorState === 'purple') {
        award(LINE.purple, POINTS.purple);
        note(notes, NOTE.purple, i, POINTS.purple);
      }
      of.sector.index = i as TSectorIndex;
      of.sector.timeMs = split;
      of.sector.state = sectorState;
      events.emit('sector');
      t.sector++;
    }
    t.lastProgress = mine;
  };

  const record = () => {
    if (car.speed > log.topSpeed) log.topSpeed = car.speed;
    const mine = field.progress[PLAYER];
    while (t.nextPositionM <= mine && log.positions < log.position.length) {
      log.position[log.positions++] = state.position;
      t.nextPositionM += POSITION_EVERY_M;
    }
    while (t.nextTraceS <= field.clock.raceS && log.traces < TRACE_MAX) {
      log.trace[log.traces++] = Math.min(UINT16_MAX, Math.max(0, Math.round(car.distance)));
      t.nextTraceS += 1;
    }
  };

  return {
    log,
    sectorStates,
    ahead,
    closest,
    closestS,
    fresh,
    reset() {
      log.passes = 0;
      log.marks = 0;
      log.positions = 0;
      log.traces = 0;
      log.lines.fill(0);
      log.counts.fill(0);
      log.topSpeed = 0;
      log.towS = 0;
      log.boostS = 0;
      log.lead = false;
      log.dirty = false;
      sectorStates.fill('none');
      ahead.fill(0);
      scored.fill(0);
      hold.fill(0);
      engagedS.fill(0);
      lastContactS.fill(-Infinity);
      closest.fill(Infinity);
      closestS.fill(0);
      t.towAt = -Infinity;
      t.towNoteAt = -Infinity;
      t.sector = 0;
      t.sectorFromMs = 0;
      t.lastProgress = field.progress[PLAYER];
      t.nextPositionM = Math.max(0, Math.ceil(field.progress[PLAYER] / POSITION_EVERY_M) * POSITION_EVERY_M);
      t.nextTraceS = 0;
      t.boosting = false;
      t.towing = false;
      t.armed = false;
      state.sectorMs.fill(NaN);
      state.points = 0;
      state.overtakes = 0;
      state.clean = 0;
      state.contacts = 0;
      state.position = car.place;
    },
    step(dt) {
      state.position = car.place;
      barriers();
      bumps();
      passes(dt);
      energy(dt);
      sectors(dt);
      record();
      return !Number.isNaN(field.finishS[PLAYER]);
    },
    bank() {
      award(LINE.finish, FINISH_POINTS[Math.min(FINISH_POINTS.length, state.position) - 1]);
      if (!log.dirty) award(LINE.cleanRace, POINTS.cleanRace);
    },
  };
};
