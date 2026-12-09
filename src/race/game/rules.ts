// What happens on a running lap (gdd 6 to 8.3), one fixed step at a time after the car has moved: catches, the chain
// and its multiplier, pending style points, wall kisses, corner grades, sector splits and the finish line.
import type { ICarSnapshot, ICarState, IChip, IGameState, IReferenceLap, ITrack, ITrail, TSectorIndex } from '../contracts';
import type { ILine, ILinePoint } from '../sim/line';
import type { IVehicleEvents } from '../sim/vehicle';
import type { IEvents } from './events';
import type { IPickups } from './pickups';
import { note, NOTE, type ISession } from './session';

const CHAIN_STEP = 15;
const MULTIPLIER_MAX = 5;
const SPARK_POINTS = 10;
const CHIP_POINTS = 200;
const TRAIL_POINTS = 300;
const CENTURY = 100;
const CENTURY_POINTS = 500;
const KISS_POINTS = 100;
const KISS_CHAIN = 5;
const KISS_GAP_MIN = 0.15;
const KISS_GAP_MAX = 0.5;
const KISS_SPEED = 100 / 3.6;
const KISS_HOLD_S = 0.25;
const PERFECT_POINTS = 100;
const GOOD_POINTS = 50;
const PERFECT_LINE_M = 0.5;
const GOOD_LINE_M = 1.0;
const PERFECT_PACE = 0.97;
const GOOD_PACE = 0.9;
const RECOVER_SPARKS = 5;
const RECOVER_S = 3;
const EPISODE_GAP_S = 0.5; // a touch this soon after the last one belongs to the same contact
const TOOLS_PER_TRAIL = 8;

/** How many whole times b fits in a, for counts: rare paths run unoptimised, where a fractional a / b is boxed. */
const whole = (a: number, b: number) => (a - (a % b)) / b;

/** IGameState as its one writer sees it. */
export type TGameStateWritable = { -readonly [K in keyof IGameState]: IGameState[K] };

export interface IRulesDeps {
  readonly track: ITrack;
  readonly line: ILine;
  readonly chips: readonly IChip[];
  readonly trails: readonly ITrail[];
  readonly state: TGameStateWritable;
  readonly session: ISession;
  readonly events: IEvents;
  readonly car: Readonly<ICarState>;
  readonly prev: Readonly<ICarSnapshot>;
  readonly carEvents: Readonly<IVehicleEvents>;
  readonly reference: Readonly<IReferenceLap>;
  readonly vRef: Float32Array; // reference speed per metre
}

export interface IRules {
  readonly sparkCaught: Uint8Array; // per spark this lap, for the view
  readonly toolCaught: Uint8Array;
  /** Pickups exist once the layout job ran. */
  attach(pickups: IPickups, sparks: number): void;
  /** gdd 6.4: the pace a Perfect needs, as the mode's Push factor. */
  setPace(factor: number): void;
  resetLap(): void;
  /** After a seek: cursors and corner progress follow the car. */
  rewind(): void;
  /** One running step; dt in seconds. True when the car crossed the line and the lap is complete. */
  step(dt: number): boolean;
  /** Pending points into the score: at each sector line and at the finish. */
  bank(): void;
  /** Lap time at the moment the car crossed the line in the last step. */
  readonly lineMs: { value: number };
}

export const createRules = (deps: IRulesDeps): IRules => {
  const { track, line, chips, trails, state, session, events, car, prev, carEvents, reference, vRef } = deps;
  const corners = track.corners;
  const graded = Int8Array.from(corners.flatMap((corner, c) => (corner.graded && corner.apexS !== null ? [c] : [])));
  const sectorLines = [track.sectors[1].from, track.sectors[2].from];
  const sectorTotals = [0, 0, 0];
  chips.forEach((chip) => sectorTotals[chip.sector]++);
  const forkPartner = Int16Array.from(chips, (chip, i) => (chip.fork === null ? -1 : chips.findIndex((other, j) => j !== i && other.fork === chip.fork)));
  const sparkCaught = new Uint8Array(512);
  const toolCaught = new Uint8Array(trails.length * TOOLS_PER_TRAIL);
  const of = events.of;
  const point: ILinePoint = { s: 0, d: 0, slope: 0, bend: 0 };
  // per step numbers live on one object: see ghost.ts
  const t = {
    from: 0, // s at the start of the step
    to: 0,
    wrapped: false,
    stepMs: 0,
    crossMs: 0, // whole ms at the next sector line or the finish, had the car passed it this step
    pace: 1, // mode factor for corner grades
    sinceContact: EPISODE_GAP_S,
    recoverLeft: 0,
    recoverSparks: 0,
    recoverChain: 0,
    sector: 0 as TSectorIndex,
    sectorFromMs: 0,
    setCount: 0,
  };
  const lineMs = { value: 0 };
  const zone = new Int8Array(corners.length); // 1 while inside a graded zone
  const apexGrade = new Int8Array(corners.length); // 2 within 0.5 m of the line at the apex, 1 within 1 m
  const zoneWall = new Uint8Array(corners.length);
  const kissHeld = new Float64Array(corners.length);
  const kissed = new Uint8Array(corners.length);
  let pickups: IPickups | null = null;

  /** Did this step carry the car past x? Tiny, so it inlines wherever it is called. */
  const passed = (x: number) => (t.wrapped ? x > t.from || x <= t.to : x > t.from && x <= t.to);
  /** Lap time, whole ms, when the car passed x inside this step. Called every step, so it runs optimised: a crossing
   * is rare, and a double computed in cold code is boxed on the heap. */
  const timeAt = (x: number) => {
    const covered = t.wrapped ? track.length - t.from + t.to : t.to - t.from;
    const part = t.wrapped && x <= t.to ? track.length - t.from + x : x - t.from;
    return Math.round(state.lapMs - t.stepMs + (covered > 0 ? (t.stepMs * part) / covered : t.stepMs));
  };

  const setMultiplier = () => {
    const next = Math.min(MULTIPLIER_MAX, 1 + whole(state.chain, CHAIN_STEP));
    if (next > state.multiplier) {
      state.multiplier = next;
      of.chain.multiplier = next;
      events.emit('chain');
      note(session, NOTE.chain, next, 0);
    } else state.multiplier = next;
  };

  const addChain = (links: number) => {
    state.chain += links;
    setMultiplier();
  };

  const contact = () => {
    if (state.chain > 0) {
      t.recoverChain = Math.floor(state.chain / 2);
      t.recoverLeft = RECOVER_S;
      t.recoverSparks = 0;
    }
    state.chain = 0;
    state.multiplier = 1;
    state.pending = 0;
    note(session, NOTE.contact, 0, 0);
    for (let c = 0; c < corners.length; c++) if (zone[c] === 1) zoneWall[c] = 1;
  };

  const walls = (dt: number) => {
    if (carEvents.impact > 0) {
      of.contact.impact = carEvents.impact;
      events.emit('contact');
    }
    if (carEvents.scrape) events.emit('scrape');
    if ((carEvents.impact > 0 || carEvents.scrape) && t.sinceContact >= EPISODE_GAP_S) contact();
    t.sinceContact = car.wallContact ? 0 : t.sinceContact + dt;
    if (carEvents.kerb) events.emit('kerb');
    if (carEvents.shift) {
      of.shift.gear = car.gear;
      events.emit('shift');
    }
  };

  const spark = () => {
    state.sparks++;
    state.score += SPARK_POINTS * state.multiplier;
    addChain(1);
    of.spark.rung = state.multiplier >= MULTIPLIER_MAX ? CHAIN_STEP - 1 : state.chain % CHAIN_STEP;
    events.emit('spark');
    if (t.recoverLeft > 0 && ++t.recoverSparks >= RECOVER_SPARKS) {
      t.recoverLeft = 0;
      addChain(t.recoverChain);
      note(session, NOTE.recovered, 0, 0);
    }
  };

  const catchChip = (i: number) => {
    const chip = chips[i];
    if (state.collected[i] === 1 || (forkPartner[i] >= 0 && state.collected[forkPartner[i]] === 1)) return;
    state.collected[i] = 1;
    state.chips++;
    session.lapBySector[chip.sector]++;
    session.order[session.orderCount++] = i;
    state.score += CHIP_POINTS;
    const fresh = state.set[i] === 0;
    of.chip.index = i;
    of.chip.gold = chip.gold;
    of.chip.fresh = fresh;
    events.emit('chip');
    note(session, NOTE.chip, i, fresh ? 1 : 0);
    if (!fresh) return;
    state.set[i] = 1;
    session.freshLap[i] = 1;
    session.newThisLap++;
    session.dirty = true;
    t.setCount++;
    let inSector = 0;
    for (let j = 0; j < chips.length; j++) if (chips[j].sector === chip.sector) inSector += state.set[j];
    if (inSector === sectorTotals[chip.sector]) {
      of.set.scope = chip.sector;
      events.emit('set');
      note(session, NOTE.setDone, chip.sector, 0);
    }
    if (t.setCount === chips.length) {
      session.fullSetLap = true;
      of.set.scope = 3;
      events.emit('set');
      note(session, NOTE.fullSet, 0, 0);
    }
  };

  const catchTool = (index: number) => {
    toolCaught[index] = 1;
    state.tools++;
    state.score += SPARK_POINTS * state.multiplier;
    addChain(1);
    of.tool.index = index;
    events.emit('tool');
    const trail = whole(index, TOOLS_PER_TRAIL);
    if (++session.toolsByTrail[trail] < TOOLS_PER_TRAIL) return;
    session.trailLap[trail] = 1;
    if (session.trailsDone[trail] === 0) {
      session.trailsDone[trail] = 1;
      session.dirty = true;
    }
    state.score += TRAIL_POINTS;
    of.trail.index = trail;
    events.emit('trail');
    note(session, NOTE.trail, trail, 0);
  };

  const catches = () => {
    if (!pickups) return;
    pickups.pass(prev, car);
    const { scan } = pickups;
    for (let k = 0; k < scan.chipCount; k++) catchChip(scan.chips[k]);
    for (let k = 0; k < scan.sparkCount; k++) {
      sparkCaught[scan.sparks[k]] = 1;
      spark();
      if (state.sparks === CENTURY && !session.century) {
        session.century = true;
        state.score += CENTURY_POINTS;
        note(session, NOTE.century, 0, 0);
      }
    }
    for (let k = 0; k < scan.toolCount; k++) catchTool(scan.tools[k]);
  };

  /** gdd 6.3: 0.15 to 0.5 m from the wall at 100 km/h or more for 0.25 s, untouched, once per corner per lap. */
  const kisses = (dt: number) => {
    const s = car.s;
    const fast = car.speed >= KISS_SPEED && !car.wallContact && car.wallGap >= KISS_GAP_MIN && car.wallGap <= KISS_GAP_MAX;
    for (let c = 0; c < corners.length; c++) {
      const corner = corners[c];
      const inside = s >= corner.kissFrom && s <= corner.kissTo;
      kissHeld[c] = inside && fast ? kissHeld[c] + dt : 0;
      if (kissHeld[c] < KISS_HOLD_S || kissed[c] === 1) continue;
      kissed[c] = 1;
      state.pending += KISS_POINTS * state.multiplier;
      addChain(KISS_CHAIN);
      const cell = Math.min(track.tables.count - 1, Math.floor(s));
      of.kiss.side = track.tables.wallLeft[cell] - car.d < track.tables.wallRight[cell] + car.d ? 1 : -1;
      events.emit('kiss');
      note(session, NOTE.kiss, c, 0);
    }
  };

  /** gdd 6.4: line position at the apex, speed at the zone end against the reference at the mode's pace. */
  const grades = () => {
    for (let g = 0; g < graded.length; g++) {
      const c = graded[g];
      const corner = corners[c];
      if (passed(corner.zoneFrom)) {
        zone[c] = 1;
        apexGrade[c] = 0;
        zoneWall[c] = car.wallContact ? 1 : 0;
      }
      if (zone[c] === 0) continue;
      if (car.wallContact) zoneWall[c] = 1;
      const apex = corner.apexS ?? 0;
      if (passed(apex)) {
        point.s = apex;
        const off = Math.abs(car.d - line.sample(point).d);
        apexGrade[c] = off <= PERFECT_LINE_M ? 2 : off <= GOOD_LINE_M ? 1 : 0;
      }
      if (!passed(corner.zoneTo)) continue;
      zone[c] = 0;
      const ref = vRef[Math.min(vRef.length - 1, Math.floor(corner.zoneTo))] * t.pace;
      if (zoneWall[c] === 1) of.corner.grade = 'wall';
      else if (apexGrade[c] === 2 && car.speed >= PERFECT_PACE * ref) of.corner.grade = 'perfect';
      else if (apexGrade[c] >= 1 && car.speed >= GOOD_PACE * ref) of.corner.grade = 'good';
      else of.corner.grade = 'wide';
      const grade = of.corner.grade;
      if (grade === 'perfect') {
        session.perfect++;
        state.pending += PERFECT_POINTS * state.multiplier;
      } else if (grade === 'good') {
        session.good++;
        state.pending += GOOD_POINTS * state.multiplier;
      }
      events.emit('corner');
      if (grade === 'perfect' || grade === 'good') note(session, NOTE.corner, c, grade === 'perfect' ? 1 : 2);
    }
  };

  /** gdd 8.3: splits against Kshitij's sector when his lap exists, else the reference; green for a personal best. */
  const closeSector = (index: TSectorIndex, atMs: number) => {
    const split = atMs - t.sectorFromMs;
    state.sectorMs[index] = split;
    const target = reference.ownerSectorsMs ? reference.ownerSectorsMs[index] : reference.sectorsMs[index];
    const best = session.bestSectorsMs[index];
    const sectorState = split < target ? 'purple' : Number.isNaN(best) || split < best ? 'green' : 'yellow';
    session.splitStates[index] = sectorState;
    if (!session.autodriveLap && (Number.isNaN(best) || split < best)) {
      session.bestSectorsMs[index] = split;
      session.dirty = true;
    }
    t.sectorFromMs = atMs;
    bank();
    of.sector.index = index;
    of.sector.timeMs = split;
    of.sector.state = sectorState;
    events.emit('sector');
    note(session, NOTE.sector, index, 0);
  };

  const bank = () => {
    state.score += state.pending;
    state.pending = 0;
  };

  const countSet = () => {
    let n = 0;
    for (let i = 0; i < chips.length; i++) n += state.set[i];
    return n;
  };

  return {
    sparkCaught,
    toolCaught,
    lineMs,
    attach(next, sparks) {
      pickups = next;
      state.sparksTotal = sparks;
    },
    setPace(factor) {
      t.pace = factor;
    },
    resetLap() {
      state.chain = 0;
      state.multiplier = 1;
      state.pending = 0;
      state.sparks = 0;
      state.tools = 0;
      state.chips = 0;
      state.score = 0;
      state.collected.fill(0);
      state.sectorMs.fill(NaN);
      sparkCaught.fill(0);
      toolCaught.fill(0);
      zone.fill(0);
      zoneWall.fill(0);
      kissHeld.fill(0);
      kissed.fill(0);
      t.sinceContact = EPISODE_GAP_S;
      t.recoverLeft = 0;
      t.sector = 0;
      t.sectorFromMs = 0;
      t.setCount = countSet();
      pickups?.rewind(car);
    },
    rewind() {
      pickups?.rewind(car);
      zone.fill(0);
      t.sector = car.s >= sectorLines[1] ? 2 : car.s >= sectorLines[0] ? 1 : 0;
      t.setCount = countSet();
    },
    step(dt) {
      t.from = prev.s;
      t.to = car.s;
      t.wrapped = car.s < prev.s;
      t.stepMs = dt * 1000;
      if (t.recoverLeft > 0) t.recoverLeft -= dt;
      walls(dt);
      catches();
      kisses(dt);
      grades();
      // one step covers under a metre and the lines sit hundreds apart, so at most one line is passed per step
      const mark = t.sector < 2 ? sectorLines[t.sector] : 0;
      t.crossMs = timeAt(mark);
      if (t.sector < 2 && passed(mark)) {
        const index = t.sector;
        t.sector = (t.sector + 1) as TSectorIndex;
        session.splitStates[t.sector] = 'live';
        closeSector(index, t.crossMs);
      }
      if (!t.wrapped || car.distance < track.length - 1) return false;
      lineMs.value = t.crossMs;
      closeSector(2, lineMs.value);
      return true;
    },
    bank,
  };
};
