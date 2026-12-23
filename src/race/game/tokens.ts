// The tokens of a race (contracts ITokenField): gates of light to drive through. Wherever the road runs straight enough
// they stand in arcs that leave the racing line for the far side of the road and come back to it, so taking them means
// steering and an arc always hands the car back in time for the next corner; one more stands at each apex. A car left to
// ride the line meets only an arc's first and last gates. layTokens is pure, so the world can draw the same tokens from
// the track alone. The player collects a token by reaching it within CATCH_M across; the step reads typed arrays and
// caller owned objects only, so collecting allocates nothing.
import type { IRivalState, IToken, ITokenField, ITrack } from '../contracts';
import type { IClock } from '../sim/rival';
import { OPEN_K } from '../sim/vehicle';

export const TOKEN_POINTS = { line: 25, away: 50 } as const; // away: far enough from the racing line to need a turn of the wheel
const AWAY_M = 2.2;
const CATCH_M = 2.3; // half a gate and a little over: the car goes through it or clips its foot
const ARC_S = 3.3; // seconds an arc takes at a casual pace, out and back
const SHORT_ARC_S = 1.7; // the least the end of a stretch must hold, for an arc that goes less far
const GATE_S = 0.32; // seconds between gates
const REST_S = 0.8; // and between two arcs
const FAR_M = 5.6; // from the line at an arc's middle: what a held key can still follow
const EDGE_INSET_M = 2.1; // a gate's middle stays this far inside the painted edge
const WALL_INSET_M = 2.6; // and this far off a barrier: room for the car to come through without touching it
const BEND_M = 12; // a bend shorter than this does not end a stretch
const MARGIN = { start: 10, end: 32 }; // metres an arc keeps clear of the bend before it, and of the next one, where the car must be back on its line
const GRID_CLEAR_M = 150; // no tokens on the road behind the line: the grid stands there and the race ends there
const PACE = { from: 34, accel: 7, top: 84 }; // m/s, m/s²: how fast a casual car runs down a stretch

/** The stretches of the lap where the road runs straight enough to play on, as metre and length. */
const stretches = (track: ITrack) => {
  const { curvature, count } = track.tables;
  const open = Array.from({ length: count }, (_, i) => Math.abs(curvature[i]) < OPEN_K);
  const from = open.indexOf(false); // starting in a bend, no stretch is cut in two by the end of the table
  const found: { from: number; span: number }[] = [];
  let start = -1;
  let bend = 0;
  for (let k = 0; k <= count; k++) {
    if (k < count && open[(from + k) % count]) {
      if (start < 0) start = k;
      bend = 0;
    } else if (start >= 0 && (++bend > BEND_M || k === count)) {
      found.push({ from: from + start, span: k - bend - start + 1 });
      start = -1;
      bend = 0;
    }
  }
  return found;
};

/** Every token of the lap, in lap order. */
export const layTokens = (track: ITrack): IToken[] => {
  const { line, edgeLeft, edgeRight, wallLeft, wallRight, count } = track.tables;
  const cell = (s: number) => Math.min(count - 1, Math.floor(track.wrap(s)));
  const tokens: IToken[] = [];
  const add = (s: number, across: number) => {
    const at = track.wrap(s);
    const i = cell(s);
    const d = Math.max(-Math.min(edgeRight[i] - EDGE_INSET_M, wallRight[i] - WALL_INSET_M), Math.min(edgeLeft[i] - EDGE_INSET_M, wallLeft[i] - WALL_INSET_M, across));
    if (at < track.length - GRID_CLEAR_M) tokens.push({ s: at, d, value: Math.abs(d - line[i]) > AWAY_M ? TOKEN_POINTS.away : TOKEN_POINTS.line });
  };

  for (const { from, span } of stretches(track)) {
    const end = span - MARGIN.end;
    for (let x = MARGIN.start; x < end; ) {
      const speed = Math.min(PACE.top, Math.sqrt(PACE.from ** 2 + 2 * PACE.accel * x));
      const seconds = Math.min(ARC_S, (end - x) / speed);
      if (seconds < SHORT_ARC_S) break;
      const long = seconds * speed;
      const middle = cell(from + x + long / 2);
      const left = edgeLeft[middle] - EDGE_INSET_M - line[middle];
      const right = edgeRight[middle] - EDGE_INSET_M + line[middle];
      // toward the side with more road, as far as a car can sweep in the time
      const away = (left > right ? 1 : -1) * Math.min(Math.max(left, right), (FAR_M * seconds) / ARC_S);
      const gates = Math.max(4, Math.round(seconds / GATE_S) - 1);
      for (let g = 1; g <= gates; g++) {
        const s = from + x + (long * g) / (gates + 1);
        add(s, line[cell(s)] + away * Math.sin((Math.PI * g) / (gates + 1)));
      }
      x += long + REST_S * speed;
    }
  }
  for (const corner of track.corners) if (corner.apexS !== null) add(corner.apexS, line[cell(corner.apexS)]);
  return tokens.sort((a, b) => a.s - b.s);
};

export interface ITokens extends ITokenField {
  laps: number; // of the race: its tokens are a lap's, this many times
  /** A new race, or the car moved: every token stands again and the next one is the first ahead of the car. */
  restart(car: Readonly<IRivalState>): void;
  /** A rewind to the race time on clock: tokens taken later stand again, and the next one is the first ahead of the car. */
  rewind(car: Readonly<IRivalState>, clock: Readonly<IClock>): void;
  /** The index of a token the car reached and caught since the last call, or -1; call until it returns -1. */
  reach(car: Readonly<IRivalState>, clock: Readonly<IClock>): number;
}

export const createTokens = (track: ITrack): ITokens => {
  const tokens = layTokens(track);
  const count = tokens.length;
  const tokenS = Float64Array.from(tokens, (token) => token.s);
  const tokenD = Float64Array.from(tokens, (token) => token.d);
  const taken = new Uint8Array(count);
  const takenAt = new Float64Array(count).fill(NaN);
  const cursor = { next: 0 };

  // race distance is s from the line on, negative on the grid; every lap lays the same tokens again. next counts them
  // over the whole race, so its lap and its place in the lap both come out of it
  const at = (k: number) => tokenS[k % count] + Math.floor(k / count) * track.length;
  const firstAhead = (car: Readonly<IRivalState>) => {
    let k = Math.max(0, Math.floor(car.progress / track.length)) * count;
    while (at(k) <= car.progress) k++;
    cursor.next = k;
  };

  return {
    laps: 1,
    tokens,
    taken,
    restart(car) {
      taken.fill(0);
      takenAt.fill(NaN);
      firstAhead(car);
    },
    rewind(car, clock) {
      for (let i = 0; i < count; i++) {
        if (!(takenAt[i] > clock.raceS)) continue;
        taken[i] = 0;
        takenAt[i] = NaN;
      }
      firstAhead(car);
    },
    reach(car, clock) {
      while (count > 0 && at(cursor.next) <= car.progress) {
        const i = cursor.next++ % count;
        // the first gate of a lap stands every other one up again behind the car
        if (i === 0 && cursor.next > count) taken.fill(0);
        if (Math.abs(tokenD[i] - car.d) > CATCH_M) continue;
        taken[i] = 1;
        takenAt[i] = clock.raceS;
        return i;
      }
      return -1;
    },
  };
};
