// The tokens of a race (contracts ITokenField): gates of light to drive through, in rows of five on the racing line
// and on the outside of every straight, plus three on the line through each apex. layTokens is pure, so the world can
// draw the same tokens from the track alone. The player collects a token by reaching it within CATCH_M across; the
// step reads typed arrays and caller owned objects only, so collecting allocates nothing.
import type { IRivalState, IToken, ITokenField, ITrack } from '../contracts';
import type { IClock } from '../sim/rival';

export const TOKEN_POINTS = { line: 25, outside: 50 } as const;
const ROW_FROM_M = 40; // the first row this far into a straight, the last as far before its end
const ROW_GAP_M = 80;
const ROW_TOKENS = 5;
const TOKEN_GAP_M = 8;
const OUTSIDE_INSET_M = 2.5; // from the painted edge
const APEX_GAP_M = 8;
const GRID_CLEAR_M = 150; // no tokens on the road behind the line: the grid stands there and the race ends there
const CATCH_M = 3.2; // half a gate plus most of a car and a looser line, so a casual lap keeps scoring
const FILL_GAP_M = 130; // a row every few seconds

/** Every token of the lap, in lap order: the same density in both games. */
export const layTokens = (track: ITrack): IToken[] => {
  const { line, edgeLeft, edgeRight, count } = track.tables;
  const cell = (s: number) => Math.min(count - 1, Math.floor(track.wrap(s)));
  const tokens: IToken[] = [];
  const add = (s: number, d: number, value: number) => {
    const at = track.wrap(s);
    if (at < track.length - GRID_CLEAR_M) tokens.push({ s: at, d, value });
  };
  for (const straight of track.straights) {
    const span = track.wrap(straight.to - straight.from);
    const rowSpan = (ROW_TOKENS - 1) * TOKEN_GAP_M;
    let outside = false;
    for (let from = ROW_FROM_M; from + rowSpan <= span - ROW_FROM_M; from += ROW_GAP_M) {
      // the outside row lies on the far side of the road from the line: taking it means leaving the line
      const left = line[cell(straight.from + from + rowSpan / 2)] <= 0;
      for (let k = 0; k < ROW_TOKENS; k++) {
        const s = straight.from + from + k * TOKEN_GAP_M;
        const i = cell(s);
        const d = !outside ? line[i] : left ? edgeLeft[i] - OUTSIDE_INSET_M : OUTSIDE_INSET_M - edgeRight[i];
        add(s, d, outside ? TOKEN_POINTS.outside : TOKEN_POINTS.line);
      }
      outside = !outside;
    }
  }
  for (const corner of track.corners) {
    if (corner.apexS === null) continue;
    for (let k = -1; k <= 1; k++) add(corner.apexS + k * APEX_GAP_M, line[cell(corner.apexS + k * APEX_GAP_M)], TOKEN_POINTS.line);
  }
  tokens.sort((a, b) => a.s - b.s);
  // a row on the line midway across any long stretch without one
  const ends = tokens.map(({ s }) => s);
  for (let k = 0; k + 1 < ends.length; k++) {
    if (ends[k + 1] - ends[k] < FILL_GAP_M) continue;
    const mid = (ends[k] + ends[k + 1]) / 2;
    for (let j = -1; j <= 1; j++) add(mid + j * APEX_GAP_M, line[cell(mid + j * APEX_GAP_M)], TOKEN_POINTS.line);
  }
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
