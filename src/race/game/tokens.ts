// The tokens of a race (contracts ITokenField): gates of light to drive through, in rows of five on the racing line
// and on the outside of every straight, plus three on the line through each apex. layTokens is pure, so the world can
// draw the same tokens from the track alone. The player collects a token by reaching it within CATCH_M across; the
// step reads typed arrays and caller owned objects only, so collecting allocates nothing.
import type { IRivalState, IToken, ITokenField, ITrack, TVenueMode } from '../contracts';
import type { IClock } from '../sim/rival';

export const TOKEN_POINTS = { line: 25, outside: 50 } as const;
const ROW_FROM_M = 40; // the first row this far into a straight, the last as far before its end
const ROW_GAP_M: Readonly<Record<TVenueMode, number>> = { compete: 120, collect: 80 }; // alone in Monaco, more to collect
const ROW_TOKENS = 5;
const TOKEN_GAP_M = 8;
const OUTSIDE_INSET_M = 2.5; // from the painted edge
const APEX_GAP_M = 8;
const GRID_CLEAR_M = 150; // no tokens on the road behind the line: the grid stands there and the race ends there
// half a gate plus most of a car; alone in Monaco the gates forgive a looser line, so a casual lap keeps scoring
const CATCH_M: Readonly<Record<TVenueMode, number>> = { compete: 1.5, collect: 3.2 };
const FILL_GAP_M: Readonly<Record<TVenueMode, number>> = { compete: Infinity, collect: 130 }; // alone, a row every few seconds

/** Every token of the lap for this mode, in lap order. */
export const layTokens = (track: ITrack, mode: TVenueMode): IToken[] => {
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
    for (let from = ROW_FROM_M; from + rowSpan <= span - ROW_FROM_M; from += ROW_GAP_M[mode]) {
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
  const fill = FILL_GAP_M[mode];
  const ends = tokens.map(({ s }) => s);
  for (let k = 0; k + 1 < ends.length; k++) {
    if (ends[k + 1] - ends[k] < fill) continue;
    const mid = (ends[k] + ends[k + 1]) / 2;
    for (let j = -1; j <= 1; j++) add(mid + j * APEX_GAP_M, line[cell(mid + j * APEX_GAP_M)], TOKEN_POINTS.line);
  }
  return tokens.sort((a, b) => a.s - b.s);
};

export interface ITokens extends ITokenField {
  /** A new race, or the car moved: every token stands again and the next one is the first ahead of the car. */
  restart(car: Readonly<IRivalState>): void;
  /** A rewind to the race time on clock: tokens taken later stand again, and the next one is the first ahead of the car. */
  rewind(car: Readonly<IRivalState>, clock: Readonly<IClock>): void;
  /** The index of a token the car reached and caught since the last call, or -1; call until it returns -1. */
  reach(car: Readonly<IRivalState>, clock: Readonly<IClock>): number;
}

export const createTokens = (track: ITrack, mode: TVenueMode): ITokens => {
  const tokens = layTokens(track, mode);
  const count = tokens.length;
  const tokenS = Float64Array.from(tokens, (token) => token.s);
  const tokenD = Float64Array.from(tokens, (token) => token.d);
  const taken = new Uint8Array(count);
  const takenAt = new Float64Array(count).fill(NaN);
  const cursor = { next: 0 };
  const reachM = CATCH_M[mode];

  // race distance is s on the lap from the line on, and negative on the grid: every token lies ahead of the grid
  const firstAhead = (car: Readonly<IRivalState>) => {
    let i = 0;
    while (i < count && tokenS[i] <= car.progress) i++;
    cursor.next = i;
  };

  return {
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
      while (cursor.next < count && tokenS[cursor.next] <= car.progress) {
        const i = cursor.next++;
        if (Math.abs(tokenD[i] - car.d) > reachM) continue;
        taken[i] = 1;
        takenAt[i] = clock.raceS;
        return i;
      }
      return -1;
    },
  };
};
