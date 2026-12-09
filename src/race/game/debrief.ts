// The debrief view of v3 section 8, built once at the finish from the race log: the classification with the running
// rivals' times extrapolated, points lines, overtakes, the position chart, sectors, the numbers, the map with this
// race's marks, the chapters reached, one honest next goal and the share text.
import { Vector3 } from 'three';
import type {
  IDebriefChapter,
  IDebriefLine,
  IDebriefOvertake,
  IDebriefRow,
  IDebriefView,
  IMinimapData,
  IRivalInfo,
  ISectorTile,
  ITrack,
  TSectorState,
} from '../contracts';
import { CAR_NUMBER } from '../car/spec';
import { COPY, fill } from '../content';
import { PLAYER, type IField } from '../sim/field';
import { gapTime, lapTime, seconds3, splitTime, tenthsTime } from './format';
import { LINE, type IRules, type TGameStateWritable } from './rules';

const MAP_EVERY_M = 20;
const MAP_MARGIN = 0.04;
const EXTRAPOLATE_FLOOR = 20; // m/s: a rival stopped by a spin still finishes in the classification
const PLAYER_COLOUR = 0x1f2a44; // the player's dark matte blue
const MARK_KINDS = ['overtake', 'lost', 'bump'] as const;
const LETTERS: Readonly<Record<TSectorState, ISectorTile['letter']>> = { none: '', live: '', purple: 'P', green: 'G', yellow: 'Y' };
const D = COPY.debrief;
const L = COPY.game.lines;
const GOALS = COPY.game.goals;

export interface IDebriefInput {
  readonly id: number;
  readonly raceMs: number;
  readonly autodrive: boolean;
  readonly isBest: boolean;
  readonly bestMs: number | null;
  readonly reactionMs: number;
  readonly devOwnerRace: string | null;
}

export interface IDebriefBuilder {
  /** The minimap without marks: north up, fitted into a unit box with 4 percent margins. */
  map(): IMinimapData;
  build(input: IDebriefInput, state: Readonly<TGameStateWritable>, rules: IRules): IDebriefView;
}

export const createDebriefBuilder = (track: ITrack, field: IField, info: readonly IRivalInfo[]): IDebriefBuilder => {
  const p = new Vector3();
  const fit = { minX: 0, minY: 0, scale: 1, offsetX: 0, offsetY: 0 };
  let base: IMinimapData | null = null;

  const toMap = (s: number, d: number) => {
    track.toWorld(track.wrap(s), d, p);
    return { x: fit.offsetX + (p.x - fit.minX) * fit.scale, y: fit.offsetY + (p.z - fit.minY) * fit.scale };
  };

  const map = (): IMinimapData => {
    if (base) return base;
    const count = Math.floor(track.length / MAP_EVERY_M) + 1;
    const raw = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      track.toWorld(Math.min(i * MAP_EVERY_M, track.length - 0.01), 0, p);
      raw[i * 2] = p.x;
      raw[i * 2 + 1] = p.z;
    }
    let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < count; i++) {
      minX = Math.min(minX, raw[i * 2]);
      maxX = Math.max(maxX, raw[i * 2]);
      minY = Math.min(minY, raw[i * 2 + 1]);
      maxY = Math.max(maxY, raw[i * 2 + 1]);
    }
    const box = 1 - 2 * MAP_MARGIN;
    fit.scale = box / Math.max(maxX - minX, maxY - minY);
    fit.minX = minX;
    fit.minY = minY;
    fit.offsetX = MAP_MARGIN + (box - (maxX - minX) * fit.scale) / 2;
    fit.offsetY = MAP_MARGIN + (box - (maxY - minY) * fit.scale) / 2;
    const points = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      points[i * 2] = fit.offsetX + (raw[i * 2] - minX) * fit.scale;
      points[i * 2 + 1] = fit.offsetY + (raw[i * 2 + 1] - minY) * fit.scale;
    }
    const at = (s: number) => Math.round(s / MAP_EVERY_M);
    base = { points, sectorStarts: [0, at(track.sectors[1].from), at(track.sectors[2].from)], marks: [] };
    return base;
  };

  /** A corner label inside a braking zone, else a straight's name, else the nearest corner's label. */
  const where = (s: number) => {
    const corner = track.cornerAt(s);
    if (corner) return corner.label;
    const cell = Math.min(field.tables.straightAt.length - 1, Math.floor(s));
    const straight = field.tables.straightAt[cell];
    if (straight >= 0 && track.tables.straight[cell] === 1) return track.straights[straight].name;
    let nearest = track.corners[0];
    for (const other of track.corners) {
      if (Math.abs(track.delta(other.apexS ?? other.markerS, s)) < Math.abs(track.delta(nearest.apexS ?? nearest.markerS, s))) nearest = other;
    }
    return nearest.label;
  };

  /** The first straight that starts after s: where the next chance to pass is. */
  const nextStraight = (s: number) => {
    let best = track.straights[0];
    for (const straight of track.straights) if (track.wrap(straight.from - s) < track.wrap(best.from - s)) best = straight;
    return best?.name ?? where(s);
  };

  /** Every car's race time in ms: the finished ones as they crossed, the rest from the distance left at their speed. */
  const classify = (raceMs: number) => {
    const rows: { id: number; ms: number }[] = [];
    for (let id = 0; id < field.cars.length; id++) {
      if (id !== PLAYER && field.traffic.active[id] === 0) continue;
      const finished = !Number.isNaN(field.finishS[id]);
      const left = Math.max(0, track.length - field.progress[id]);
      const ms = finished ? field.finishS[id] * 1000 : raceMs + (left / Math.max(EXTRAPOLATE_FLOOR, field.cars[id].speed)) * 1000;
      rows.push({ id, ms });
    }
    return rows.sort((a, b) => a.ms - b.ms || a.id - b.id);
  };

  const pointsLines = (state: Readonly<TGameStateWritable>, rules: IRules): IDebriefLine[] => {
    const { lines, counts } = rules.log;
    const n = (line: number) => counts[line];
    const rows: [string, number][] = [[fill(L.finish, { position: state.position }), lines[LINE.finish]]];
    if (n(LINE.overtakes) > 0) rows.push([n(LINE.overtakes) === 1 ? L.overtake : fill(L.overtakes, { n: n(LINE.overtakes) }), lines[LINE.overtakes]]);
    if (n(LINE.clean) > 0) rows.push([fill(L.clean, { n: n(LINE.clean) }), lines[LINE.clean]]);
    if (n(LINE.late) > 0) rows.push([fill(L.late, { n: n(LINE.late) }), lines[LINE.late]]);
    if (n(LINE.tow) > 0) rows.push([fill(L.tow, { n: n(LINE.tow) }), lines[LINE.tow]]);
    if (n(LINE.lead) > 0) rows.push([L.lead, lines[LINE.lead]]);
    if (n(LINE.cleanRace) > 0) rows.push([L.cleanRace, lines[LINE.cleanRace]]);
    if (n(LINE.purple) > 0) rows.push([fill(L.purple, { n: n(LINE.purple) }), lines[LINE.purple]]);
    if (n(LINE.contacts) > 0) rows.push([fill(L.contacts, { n: n(LINE.contacts) }), lines[LINE.contacts]]);
    if (n(LINE.spins) > 0) rows.push([fill(L.spins, { n: n(LINE.spins) }), lines[LINE.spins]]);
    if (n(LINE.walls) > 0) rows.push([fill(L.walls, { n: n(LINE.walls) }), lines[LINE.walls]]);
    return rows.map(([label, points]) => ({ label, points }));
  };

  const overtakes = (rules: IRules): IDebriefOvertake[] => {
    const { log } = rules;
    return Array.from({ length: log.passes }, (_, k) => {
      const { number, code, chapter, livery } = info[log.passRival[k]];
      return {
        rival: chapter.short,
        number,
        code,
        colour: livery.base,
        where: where(log.passS[k]),
        at: tenthsTime(log.passMs[k]),
        clean: log.passClean[k] === 1,
        late: log.passLate[k] === 1,
        tow: log.passTow[k] === 1,
        points: log.passPoints[k],
      };
    });
  };

  /** Exactly one goal, always one the visitor can act on next race. */
  const nextGoal = (rules: IRules, order: readonly { id: number }[], input: IDebriefInput) => {
    const place = order.findIndex((row) => row.id === PLAYER);
    if (place === 0) return rules.log.dirty ? GOALS.clean : fill(GOALS.faster, { time: lapTime(Math.min(input.raceMs, input.bestMs ?? Infinity)) });
    const target = order[place - 1].id;
    const { code } = info[target - 1];
    if (place === 1) return fill(GOALS.win, { code });
    const r = target - 1;
    const s = Number.isFinite(rules.closest[r]) ? rules.closestS[r] : 0;
    return fill(GOALS.pass, { code, where: nextStraight(s) });
  };

  return {
    map,
    build(input, state, rules) {
      const fieldSize = field.state.enabled ? field.cars.length : 1;
      const order = classify(input.raceMs);
      const winnerMs = order[0].ms;
      const position = state.position;
      const car = field.cars[PLAYER];
      const classification: IDebriefRow[] = order.map(({ id, ms }, k) => {
        const you = id === PLAYER;
        const rival = you ? null : info[id - 1];
        return {
          position: k + 1,
          car: id,
          number: rival?.number ?? CAR_NUMBER,
          code: rival?.code ?? '',
          short: rival?.chapter.short ?? D.you,
          colour: rival?.livery.base ?? PLAYER_COLOUR,
          gap: k === 0 ? '' : gapTime(ms - winnerMs),
          passed: field.cars[id].passed && !you,
          anchor: rival?.chapter.anchor ?? null,
          you,
        };
      });
      const tile = (i: number): ISectorTile => ({
        name: track.sectors[i].name,
        split: Number.isNaN(state.sectorMs[i]) ? '' : splitTime(state.sectorMs[i]),
        state: rules.sectorStates[i],
        letter: LETTERS[rules.sectorStates[i]],
      });
      const chapters: IDebriefChapter[] = [...info].reverse().map(({ index, chapter }) => ({
        title: chapter.title,
        years: chapter.years,
        reached: field.cars[index + 1].passed,
        anchor: chapter.anchor,
      }));
      const { log } = rules;
      const marks = Array.from({ length: log.marks }, (_, k) => ({ ...toMap(log.markS[k], log.markD[k]), kind: MARK_KINDS[log.markKind[k]] }));
      const won = position === 1;
      const raceTime = lapTime(input.raceMs);
      return {
        id: input.id,
        title: `P${position} of ${fieldSize}`,
        position,
        fieldSize,
        gained: Math.max(0, (field.state.enabled ? state.startPosition : 1) - position),
        raceTime,
        gap: won ? null : gapTime(input.raceMs - winnerMs),
        isBest: input.isBest,
        bestTime: input.bestMs === null ? null : lapTime(input.bestMs),
        points: state.points,
        pointsLines: pointsLines(state, rules),
        overtakes: overtakes(rules),
        positions: Array.from(log.position.subarray(0, log.positions)),
        sectors: [tile(0), tile(1), tile(2)],
        topKmh: Math.round(log.topSpeed * 3.6),
        avgKmh: Math.round((car.distance / Math.max(1, input.raceMs / 1000)) * 3.6),
        reaction: Number.isNaN(input.reactionMs) ? null : `${seconds3(input.reactionMs)} s`,
        contacts: state.contacts,
        towS: Math.round(log.towS * 10) / 10,
        boostS: Math.round(log.boostS * 10) / 10,
        chapters,
        classification,
        map: { ...map(), marks },
        nextGoal: nextGoal(rules, order, input),
        // the margin only against the whole field: a lone car has no second place
        realRace: won && order.length > 1 ? [D.realRaceNote, fill(D.realRaceMargin, { margin: seconds3(order[1].ms - winnerMs) })] : [D.realRaceNote],
        share: fill(COPY.game.share, { position, field: fieldSize, time: raceTime, points: state.points }),
        autodrive: input.autodrive,
        devOwnerRace: input.devOwnerRace,
      };
    },
  };
};
